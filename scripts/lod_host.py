"""One local approval, one immutable Godot adapter package. No network listener."""
import difflib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import time


def check(value, reason='Package or game files changed'):
    if not value:
        raise ValueError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest() if data is not None else None


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def target(root, name):
    check(re.fullmatch(r'[A-Za-z0-9_ -]+(?:/[A-Za-z0-9_ -]+)+\.(?:gd|res|glb)', name), 'Unsafe path')
    file = root / name
    check(root.is_absolute() and file.resolve() == file and file.parent.is_dir() and
          not file.is_symlink() and (not file.exists() or file.is_file()), 'Unsafe target')
    return file


def read(path):
    if not path.exists():
        return None
    check(not path.is_symlink() and path.is_file() and path.stat().st_size <= 64 * 1024**2)
    return path.read_bytes()


def prepare(package, root, store):
    spec = json.loads((package / 'manifest.json').read_text())
    check(set(spec) == {'project','asset','run','source','original','take','candidate',
                        'benchmark','strategy','evidence','files'})
    check(re.fullmatch('[a-f0-9-]{36}', spec['run']) and spec['take'] in (1,2,3))
    check(spec['source'].endswith('.glb') and digest(read(target(root, spec['source']))) == spec['original'])
    files = spec.pop('files')
    check(1 <= len(files) <= 12 and len(set(files)) == len(files))
    plan = dict(spec, files=[], nonce=secrets.token_hex(16))
    payload = {}
    for name, expected in files.items():
        path = target(root, name)
        old = read(path)
        new = read(target(package / 'after', name))
        check(digest(old) == expected and new and new != old, 'Unexpected input for ' + name)
        entry = dict(path=name, before=expected, after=digest(new), size=len(new))
        if name.endswith('.gd'):
            check(old is not None and len(new)<512*1024 and len(old)<512*1024)
            entry['diff'] = ''.join(difflib.unified_diff(old.decode().splitlines(True),
                                      new.decode().splitlines(True), name, name))
        else:
            check(name.endswith('.res') and old is None and new[:4] in (b'RSCC', b'RSRC'))
        plan['files'].append(entry)
        payload[entry['after']] = new
        if old is not None:
            payload[expected] = old
    plan['files'].sort(key=lambda f: (f['before'] is not None, f['path']))
    check(len(canonical(plan)) < 96000, 'Review is too large')
    ticket = dict(plan=plan, status='pending', expires=int(time.time()*1000)+86400000)
    ticket['digest'] = digest(canonical(ticket))
    folder = store / ticket['digest']
    folder.mkdir(parents=True, mode=0o700)
    for key, content in payload.items():
        (folder / key).write_bytes(content)
    (folder / 'ticket.json').write_bytes(canonical(ticket))
    return ticket


def load_ticket(store, key):
    check(re.fullmatch('[0-9a-f]{64}', key))
    ticket = json.loads((store / key / 'ticket.json').read_text())
    check(ticket.pop('digest') == key == digest(canonical(ticket)))
    return dict(ticket, digest=key)


def replace(path, before, data):
    check(digest(read(path)) == before)
    if data is None:
        path.unlink()
        return
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
            temp = Path(output.name)
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        temp.chmod(path.stat().st_mode & 0o777 if before else 0o644)
        if before is None:
            os.link(temp, path)  # Refuse to overwrite a concurrently added resource.
        else:
            check(digest(read(path)) == before)
            os.replace(temp, path)
    finally:
        if temp:
            temp.unlink(missing_ok=True)


def apply(root, folder, ticket, undo=False):
    plan = ticket['plan']
    if not undo:
        check(time.time()*1000 < ticket['expires'], 'Approval expired')
        check(digest(read(target(root, plan['source']))) == plan['original'])
    changes = []
    for item in plan['files']:
        path = target(root, item['path'])
        a, b = item['before'], item['after']
        if undo:
            a, b = b, a
        old = read(path)
        new = read(folder / b) if b else None
        check(digest(old) == a and digest(new) == b, 'Changed file: ' + item['path'])
        if a:
            check(digest(read(folder / a)) == a, 'Missing backup')
        changes.append((item['path'], a, b, old, new))
    done = []
    try:
        for name, a, b, old, new in (reversed(changes) if undo else changes):
            replace(target(root, name), a, new)
            done.append((name, b, old))
        for name, b, _ in done:
            check(digest(read(target(root, name))) == b)
    except Exception:
        for name, b, old in reversed(done):
            replace(target(root, name), b, old)
        raise


def bridge(compose, action, ticket):
    if compose is None:
        state = Path(os.environ['PD_NATIVE_HOME']).resolve(strict=True)
        sock = Path((state / 'socket').read_text())
        check(sock.parent == Path('/private/tmp') and sock.name.startswith('pd-db-')
              and sock.resolve(strict=True) == sock and sock.stat().st_uid == os.getuid()
              and not sock.stat().st_mode & 0o077, 'Start the native studio first')
        root = Path(__file__).resolve().parents[1]
        exe = root.parents[1] / 'MacOS/Prop Dragon'
        env = dict(PATH='/usr/bin:/bin', ELECTRON_RUN_AS_NODE='1', PGHOST=str(sock),
                   PGDATABASE='postgres', PGUSER='workshop')
        return subprocess.check_output([str(exe), str(root / 'scripts/lod-bridge.cjs')],
              env=env, input=canonical(dict(action=action, ticket=ticket))).decode().strip()
    script = Path(__file__).with_name('lod-bridge.cjs').read_text()
    return subprocess.check_output([*compose, 'exec', '-T', 'app', 'node', '-e', script],
          input=canonical(dict(action=action, ticket=ticket))).decode().strip()


def run(command, arg, projects, state, compose):
    store = state / 'lod'
    if command == 'stage-lod':
        # Desktop keeps writable state outside the app bundle. Locate gam
        # alongside the installed scripts before publishing the ticket.
        launcher = Path(__file__).resolve().parents[1] / 'gam'
        check(launcher.is_file(), 'Missing local gam launcher')
        package = Path(arg).resolve(strict=True)
        project = json.loads((package / 'manifest.json').read_text())['project']
        ticket = prepare(package, Path(projects[project]), store)
        bridge(compose, 'stage', ticket)
        print('Staged for 24 hours. Review in Copper.', ticket['digest'], flush=True)
    else:
        ticket = load_ticket(store, arg)
    key = ticket['digest']
    folder = store / key
    project = ticket['plan']['project']
    root = Path(projects[project])
    with (store / (project + '.lock')).open('a') as lock:
        if command == 'stage-lod':
            with (folder / 'listener.log').open('ab') as log:
                subprocess.Popen([sys.executable, '-I', '-B', str(launcher), 'listen-lod', key],
                                 env={**os.environ, 'GAM_DESKTOP_STATE': str(state)},
                                 stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
            return
        with (folder / 'listener.lock').open('a') as own:
            fcntl.flock(own, fcntl.LOCK_EX | fcntl.LOCK_NB)
            undo = command == 'undo-lod'
            status = bridge(compose, 'listen', ticket)
            if status == 'pending':
                bridge(compose, 'declined', ticket)
                return
            if status == 'declined':
                return
            check(status == ('installed' if undo else 'approved'), 'No matching approval')
            fcntl.flock(lock, fcntl.LOCK_EX)
            check(json.loads((state / 'projects.json').read_text()).get(project) == str(root))
            result = 'reverted' if undo else 'installed'
            # A restart between disk completion and database acknowledgement
            # must only retry acknowledgement, never write the files twice.
            receipt = folder / result
            if not receipt.exists():
                try:
                    apply(root, folder, load_ticket(store, key), undo)
                except Exception:
                    if not undo:
                        bridge(compose, 'failed', ticket)
                    raise
                receipt.write_text(str(time.time()))
            bridge(compose, result, ticket)
            print(result, key)
