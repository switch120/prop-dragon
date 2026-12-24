#!/usr/bin/env python3
"""Run a disposable ten-game integration test from the Git index."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
from urllib.request import build_opener, ProxyHandler, Request
import wave

repo = Path(__file__).resolve().parents[1]
port = int(os.getenv('GAM_TEST_PORT', '19147'))
client = build_opener(ProxyHandler({}))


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
        if get(f"/{key}/assets/{item['id']}/file") != (root / 'cue.wav').read_bytes():
            raise RuntimeError('Sound leaked across project boundary')
    # Simulate a generator creating assets in all games outside the web app.
    for root in roots:
        (root / 'new.tscn').write_text('[gd_scene format=3]\n[node name="Item" type="Node"]\n')
    expected = {key: 2 if i < 3 else 1 for i, key in enumerate(keys)}
    expect(expected, keys[:2])
    expected[keys[5]] = 2
    expect(expected, [keys[5]])
    print('PASS · Ten projects, isolated same-name files, two open, one pinned, inactive catch-up')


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
      const dir='/jobs/'+j.id+'/take-1';
      fs.mkdirSync(dir,{recursive:true});
      fs.copyFileSync('/games/'+j.project+'/art/thing.glb',dir+'/model.glb');
      await db.query('INSERT INTO copper_runs(id,project,asset,job) VALUES($1,$2,$3,$4)',[j.id,j.project,j.asset,j]);
      await db.end();
    })()"""
    subprocess.run(['docker','compose','--env-file','.local/compose.env','-f','compose.yaml','-f',
                    '.local/mounts.json','exec','-T','app','node','-e',seed],cwd=app,env=env,
                   input=json.dumps(job).encode(),check=True)
    package = app.parent / 'plan'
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
    with tempfile.TemporaryDirectory(prefix='gam-test-') as tmp:
        sandbox = Path(tmp).resolve()
        app = sandbox / 'app'
        app.mkdir()
        subprocess.run(['git', 'checkout-index', '-a', '--prefix=' + str(app) + '/'], cwd=repo, check=True)
        name = 'gam-test-' + secrets.token_hex(8)
        env = dict(os.environ, COMPOSE_PROJECT_NAME=name, GAM_PORT=str(port))
        roots = [sandbox / f'Game {n}' for n in range(10)]
        keys = [hashlib.sha256(str(root).encode()).hexdigest()[:16] for root in roots]
        for i, root in enumerate(roots):
            root.mkdir(mode=0o755)
            (root / 'project.godot').write_text(f'config_version=5\n[application]\nconfig/name="Game {i}"\n')
            with wave.open(str(root / 'cue.wav'), 'wb') as cue:
                cue.setparams((1, 2, 48000, 0, 'NONE', 'not compressed'))
                cue.writeframes(bytes([i, 0]) * 4800)

        def gam(*args):
            subprocess.run(['./gam', *args], cwd=app, env=env, check=True)

        gam('add', *roots)
        gam('pin', keys[2])
        try:
            gam('up')
            exercise(roots, keys)
            gam('verify')
            for script in ('verify-meter.mjs', 'verify-hosted.mjs'):
                with (app / 'tests' / script).open() as checks:
                    subprocess.run(['docker', 'compose', '--project-name', name, '--env-file', '.local/compose.env',
                                    '-f', 'compose.yaml', '-f', '.local/mounts.json', 'exec', '-T',
                                    '-e', 'GAM_DISPOSABLE_TEST=yes', 'app', 'node', '--input-type=module'],
                                   cwd=app, env=env, stdin=checks, check=True)
            check_lod(app, roots[0], keys[0], env, gam)
            subprocess.run(['python3', 'scripts/check-workers.py'], cwd=app, env=env, check=True)
        finally:
            # Only the randomly named, newly created test project's volumes.
            subprocess.run(['docker', 'compose', '--project-name', name, '--env-file',
                            '.local/compose.env', '-f', 'compose.yaml', '-f', '.local/mounts.json',
                            'down', '--volumes'], cwd=app, env=env, check=True)


if __name__ == '__main__':
    main()
