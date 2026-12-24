import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import lod_host as host


class LocalPackage(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name).resolve()
        self.root = base / 'game'
        self.package = base / 'package'
        self.store = base / 'private'
        for d in (self.root, self.package / 'after'):
            (d / 'art').mkdir(parents=True)
        self.script = self.root / 'art/view.gd'
        self.mesh = self.root / 'art/new.res'
        self.script.write_bytes(b'old')
        (self.root / 'art/view.glb').write_bytes(b'glb')
        (self.package / 'after/art/view.gd').write_bytes(b'new')
        (self.package / 'after/art/new.res').write_bytes(b'RSCCmesh')
        self.spec = dict(run='a'*36, project='abc', asset='model', source='art/view.glb',
                         original=host.digest(b'glb'), candidate='c'*64, take=1, benchmark='now',
                         strategy='near', evidence='timings',
                         files={'art/view.gd':host.digest(b'old'), 'art/new.res':None})
        self.stage()

    def stage(self):
        (self.package / 'manifest.json').write_text(json.dumps(self.spec))
        self.ticket = host.prepare(self.package, self.root, self.store)
        self.folder = self.store / self.ticket['digest']

    def apply(self, undo=False):
        host.apply(self.root, self.folder, host.load_ticket(self.store, self.ticket['digest']), undo)

    def test_desktop_listener_uses_bundled_launcher_and_separate_state(self):
        bundle = self.store / 'Prop Dragon.app/Contents/Resources/studio'
        state = self.store / 'Application Support/Prop Dragon/studio'
        (bundle / 'scripts').mkdir(parents=True)
        # Run a non-executable Python fixture with the same arguments as gam.
        (bundle / 'gam').write_text(
            'import json, os, sys\n'
            'print(json.dumps([sys.argv[1:], os.environ["GAM_DESKTOP_STATE"], '
            'os.environ["COMPOSE_PROJECT_NAME"], sys.flags.isolated, sys.dont_write_bytecode]))\n')
        popen = host.subprocess.Popen

        def wait_for_listener(*args, **kwargs):
            with popen(*args, **kwargs) as child:
                self.assertEqual(child.wait(timeout=5), 0)

        with (patch.object(host, '__file__', str(bundle / 'scripts/lod_host.py')),
              patch.dict(os.environ, COMPOSE_PROJECT_NAME='prop-dragon-desktop'),
              patch.object(host, 'bridge') as bridge,
              patch.object(host.subprocess, 'Popen', side_effect=wait_for_listener)):
            host.run('stage-lod', self.package, {'abc': self.root}, state, ['docker', 'compose'])
        key = bridge.call_args.args[2]['digest']
        log = state / 'lod' / key / 'listener.log'
        self.assertEqual(json.loads(log.read_text()),
                         [['listen-lod', key], str(state), 'prop-dragon-desktop', 1, True])
        self.assertEqual(self.script.read_bytes(), b'old')

    def test_missing_launcher_does_not_register_ticket(self):
        with (patch.object(host, '__file__', str(self.store / 'scripts/lod_host.py')),
              patch.object(host, 'bridge') as bridge,
              self.assertRaisesRegex(ValueError, 'Missing local gam launcher')):
            host.run('stage-lod', self.package, {'abc': self.root}, self.store, ['docker', 'compose'])
        bridge.assert_not_called()

    def test_apply_and_undo(self):
        self.assertFalse(self.mesh.exists())
        self.apply()
        self.assertEqual(self.script.read_bytes(), b'new')
        self.assertEqual(self.mesh.read_bytes(), b'RSCCmesh')
        with self.assertRaises(ValueError):
            self.apply()
        self.apply(True)
        self.assertFalse(self.mesh.exists())
        self.assertEqual(self.script.read_bytes(), b'old')

    def test_dirty_undo(self):
        self.apply()
        self.script.write_bytes(b'user')
        with self.assertRaises(ValueError):
            self.apply(True)
        self.assertEqual(self.script.read_bytes(), b'user')
        self.assertTrue(self.mesh.exists())

    def test_stale_before(self):
        self.script.write_bytes(b'user')
        with self.assertRaises(ValueError):
            self.apply()
        self.assertFalse(self.mesh.exists())

    def test_rollback(self):
        original = host.replace

        def fail(path, before, data):
            if path == self.script:
                raise OSError()
            original(path, before, data)

        with patch.object(host, 'replace', fail), self.assertRaises(OSError):
            self.apply()
        self.assertFalse(self.mesh.exists())

    def test_unsafe_or_tampered(self):
        for path in ('../game/art/view.gd', '/art/view.gd', '.git/view.gd'):
            with self.assertRaises(ValueError):
                host.target(self.root, path)
        self.mesh.symlink_to(self.script)
        with self.assertRaises(ValueError):
            self.apply()
        self.mesh.unlink()
        (self.folder / host.digest(b'new')).write_bytes(b'altered')
        with self.assertRaises(ValueError):
            self.apply()
        self.assertFalse(self.mesh.exists())


if __name__ == '__main__':
    unittest.main()
