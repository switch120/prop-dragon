#!/usr/bin/env python3
"""Run a disposable ten-game integration test using a native package."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import struct
import tempfile
import time
from urllib.request import build_opener, ProxyHandler, Request
import sys

repo = Path(__file__).resolve().parents[1]
port = int(os.getenv('GAM_TEST_PORT', '19147'))
client = build_opener(ProxyHandler({}))
session = secrets.token_hex(32)
client.addheaders = [('X-Desktop-Session', session)]


def get(path=''):
    url = f'http://127.0.0.1:{port}/api/projects' + path
    with client.open(url, timeout=8) as response:
        return response.read()


def counts():
    return {item['id']: item['total'] for item in json.loads(get()) if item['id'] != 'workshop'}


def expect(expected, active=()):
    deadline = time.monotonic() + 35
    while True:
        for key in active:
            get('/' + key)
        actual = counts()
        if actual == expected:
            return
        if time.monotonic() >= deadline:
            raise RuntimeError(f'Expected {expected}, got {actual}')
        time.sleep(1)


def exercise(roots, keys):
    expect(dict.fromkeys(keys, 1))
    for root, key in zip(roots[:2], keys):
        item, = json.loads(get('/' + key))['assets']
        if get(f"/{key}/assets/{item['id']}/file") != (root / 'fixture.glb').read_bytes():
            raise RuntimeError('Asset leaked across project boundary')
    # Simulate a generator creating assets in all games outside the web app.
    for root in roots:
        (root / 'new.tscn').write_text('[gd_scene format=3]\n[node name="Item" type="Node"]\n')
    expected = dict.fromkeys(keys, 2)
    expect(expected, keys[:2])

    def activity():
        with client.open(f'http://127.0.0.1:{port}/api/copper/library/activity/inbox') as response:
            return {n['project']: n for n in json.load(response) if n.get('monitor')}

    changes = activity()
    assert changes.keys() == set(keys)
    assert all(n['message'] == '1 added' and n['name'] == 'New' for n in changes.values())
    # Never open this game. Its file change must still refresh the catalog.
    (roots[5] / 'new.tscn').unlink()
    expected[keys[5]] = 1
    expect(expected)
    removed = activity()[keys[5]]
    assert removed['message'] == '1 removed' and removed['key'] != changes[keys[5]]['key']
    assert not removed['asset']
    print('PASS · Ten isolated projects, two open, one pinned, seven inactive, automatic catalog notices')


def check_lod(app, root, key, env, gam):
    # Only the disposable stack. Exercise the real approval endpoint, database
    # handoff, detached installer and undo against a private fixture.
    import uuid
    art = root / 'art'
    art.mkdir()
    with client.open(f'http://127.0.0.1:{port}/api/projects/workshop/assets/rig/file') as f:
        model = f.read()
    (art / 'thing.glb').write_bytes(model)
    script = art / 'view.gd'
    script.write_bytes(b'# old')
    for _ in range(40):
        asset = next((a for a in json.loads(get('/'+key))['assets'] if a['path']=='art/thing.glb'), None)
        if asset:
            break
        time.sleep(.5)
    assert asset
    run = str(uuid.uuid4())
    sha = hashlib.sha256(model).hexdigest()
    job = dict(id=run, project=key, asset=asset['id'], phase='done', digest=sha, optimization=True,
               uses=asset['uses'], version=str(asset['version']), baseline=dict(triangles=100),
               lod=dict(at='now', status='done', result={}),
               attempts=[dict(index=i, digest=sha, accepted=True, safe=True, review=dict(decision='ready'),
                              profile=dict(triangles=100-i*20)) for i in (1,2,3)])
    seed = """
    const j=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const db=new (require('pg').Client)(),fs=require('fs');
    (async()=>{
      await db.connect();
      const dir=process.env.PD_NATIVE_HOME+'/jobs/'+j.id+'/take-1';
      fs.mkdirSync(dir,{recursive:true});
      fs.copyFileSync(process.env.PD_FIXTURE+'/art/thing.glb',dir+'/model.glb');
      await db.query('INSERT INTO copper_runs(id,project,asset,job) VALUES($1,$2,$3,$4)',[j.id,j.project,j.asset,j]);
      await db.end();
    })()"""
    subprocess.run(['node','-e',seed],cwd=app,env=dict(env, PD_FIXTURE=str(root)),
                   input=json.dumps(job).encode(),check=True)
    package = root.parent / 'plan'
    (package / 'after/art').mkdir(parents=True)
    (package / 'after/art/view.gd').write_bytes(b'# new')
    (package / 'after/art/level.res').write_bytes(b'RSCCfixture')
    (package / 'manifest.json').write_text(json.dumps(dict(project=key, asset=asset['id'], run=run,
        source='art/thing.glb', original=sha, take=1, candidate=sha, benchmark='now', strategy='test',
        evidence='fixture', files={'art/level.res':None,'art/view.gd':hashlib.sha256(b'# old').hexdigest()})))
    gam('stage-lod', package)
    url = f"http://127.0.0.1:{port}/api/copper/{key}/{asset['id']}"

    def current():
        return json.loads(client.open(url).read())['runs'][0]['installation']

    ticket = current()
    assert ticket['status']=='pending' and script.read_bytes()==b'# old' and not (art / 'level.res').exists()
    request = Request(url+'/'+run+'/install',json.dumps(dict(digest=ticket['digest'],decision='approved')).encode(),
                      headers={'X-Copper-Action':'studio','Content-Type':'application/json'})
    assert json.loads(client.open(request).read())['status']=='approved'
    for _ in range(30):
        if current()['status']=='installed':
            break
        time.sleep(.5)
    assert current()['status']=='installed' and script.read_bytes()==b'# new' and (art / 'level.res').exists()
    gam('undo-lod',ticket['digest'])
    assert current()['status']=='reverted' and script.read_bytes()==b'# old' and not (art / 'level.res').exists()
    print('PASS · One-shot LOD approval, installation and guarded undo')


def main():
    app = repo / 'desktop/out/Prop Dragon-darwin-arm64/Prop Dragon.app/Contents/Resources/studio'
    with tempfile.TemporaryDirectory(prefix='pd-test-', dir='/private/tmp') as tmp:
        sandbox = Path(tmp)
        state = sandbox / 'native'
        env = dict(PATH=os.environ['PATH'], HOME=tmp, PD_NATIVE_HOME=str(state), PD_SESSION=session,
                   PD_PORT=str(port), PGDATABASE='postgres', PGUSER='workshop', GAM_DISPOSABLE_TEST='yes')
        roots = [sandbox / f'Game {n}' for n in range(10)]
        keys = [hashlib.sha256(str(root).encode()).hexdigest()[:16] for root in roots]

        def gam(*args):
            subprocess.run([sys.executable, '-I', '-B', app / 'gam', *args], cwd=app, env=env, check=True)

        for i, root in enumerate(roots):
            root.mkdir()
            (root / 'project.godot').write_text(f'config_version=5\n[application]\nconfig/name="Game {i}"\n')
            # Minimal distinct glTF files, with the same relative path in every game.
            doc = json.dumps({'asset': {'version': '2.0', 'generator': str(i)}}).encode()
            doc += b' ' * (-len(doc) % 4)
            header = struct.pack('<4sIII4s', b'glTF', 2, len(doc)+20, len(doc), b'JSON')
            (root / 'fixture.glb').write_bytes(header + doc)
            gam('add', root)
        gam('pin', keys[2])
        (state / 'jobs').mkdir()
        proc = subprocess.Popen(['node', 'desktop/service.cjs'], cwd=app, env=env)
        try:
            for _ in range(160):
                if proc.poll() is not None:
                    raise RuntimeError('Native service failed to start')
                try:
                    counts()
                    break
                except OSError:
                    time.sleep(.25)
            else:
                raise RuntimeError('Native service did not become ready')
            env['PGHOST'] = (state / 'socket').read_text()
            exercise(roots, keys)
            for script in ('verify.mjs', 'verify-meter.mjs', 'verify-hosted.mjs'):
                with (repo / 'tests' / script).open() as checks:
                    subprocess.run(['node', '--input-type=module'], cwd=app, env=env, stdin=checks, check=True)
            check_lod(app, roots[0], keys[0], env, gam)
            subprocess.run([sys.executable, repo / 'scripts/check-workers.py'], cwd=app, env=env, check=True)
        finally:
            proc.terminate()
            proc.wait(timeout=60)


if __name__ == '__main__':
    main()
