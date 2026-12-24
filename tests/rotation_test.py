"""Synthetic fixtures only. No network, real configuration or live Docker commands."""
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
import importlib.util
from io import StringIO
from pathlib import Path
import os
import runpy
import sys
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import warnings

path = Path(__file__).resolve().parents[1] / 'scripts' / 'rotate-key.py'
spec = importlib.util.spec_from_file_location('rotate', path)
rotation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rotation)

OLD = 'fixture_retired_do_not_use'
NEXT = 'fixture_replacement_do_not_use'
OTHER = 'fixture_database_material'
HOST = 'fixture_shell_override'
START = (f'# keep comment\r\nGAM_DB_PASSWORD={OTHER}\r\n'
         f"export OPENAI_API_KEY = '{OLD}'\r\nCOPPER_KEY_EXPIRES=2002-01-01T00:00:00Z\r\n"
         'OTHER_SETTING="a value # preserved"').encode()


class RotationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.state = self.root / '.local'
        self.state.mkdir(mode=0o700)
        self.env = self.state / 'compose.env'
        self.env.write_bytes(START)
        (self.state / 'mounts.json').write_text('{}')
        self.enter = self.start(patch.object(rotation.getpass, 'getpass', return_value=NEXT))
        self.date = self.start(patch('builtins.input', return_value=''))
        self.compose = self.start(patch.object(rotation.subprocess, 'run'))
        self.builder = self.start(patch.object(rotation.request, 'build_opener'))
        self.reply = self.builder.return_value.open.return_value.__enter__.return_value
        self.reply.status = 200
        self.reply.geturl.return_value = rotation.MODELS
        self.start(patch.dict(os.environ, {
            'OPENAI_API_KEY': HOST, 'COPPER_KEY_EXPIRES': HOST, 'HTTPS_PROXY': 'https://invalid.example/',
        }, clear=True))

    def start(self, replacement):
        self.addCleanup(replacement.stop)
        return replacement.start()

    def test_launch_ignores_unrelated_host_key_and_date(self):
        launcher = self.root / 'gam'
        launcher.write_bytes((path.parents[1] / 'gam').read_bytes())
        def check_launch(*args, **kwargs):
            child = kwargs.get('env', os.environ)
            self.assertNotIn('OPENAI_API_KEY', child)
            self.assertNotIn('COPPER_KEY_EXPIRES', child)
            self.assertNotIn('SSLKEYLOGFILE', child)
        self.compose.side_effect = check_launch
        with patch.object(sys, 'argv', ['gam', 'up']), patch('os.chdir'), patch('os.umask'):
            runpy.run_path(str(launcher), run_name='__main__')
        self.assertEqual(self.compose.call_count, 2)
        self.assertEqual(self.env.read_bytes(), START)

    def run_command(self, cmd='rotate-key', code=0):
        output = StringIO()
        with redirect_stdout(output), redirect_stderr(output):
            result = rotation.main(cmd, self.root)
        message = output.getvalue()
        for secret in (OLD, NEXT, HOST, OTHER):
            self.assertNotIn(secret, message)
        self.assertEqual(result, code, message)
        self.assertEqual(sorted(p.name for p in self.state.iterdir()), ['compose.env', 'mounts.json'])
        return message

    def test_hidden_input_validation_and_app_only_recreation(self):
        self.date.return_value = '2099-05-04'
        self.env.write_bytes(START + b'\nOPENAI_API_KEY=duplicate_assignment\n')
        self.assertIn('2099-05-04T00:00:00Z', self.run_command())
        self.enter.assert_called_once()
        proxy, redirect = self.builder.call_args.args
        self.assertEqual(proxy.proxies, {})
        self.assertIsNone(redirect.redirect_request(None, None, 302, '', {}, 'https://invalid.example/'))
        call = self.builder.return_value.open.call_args
        self.assertEqual(call.kwargs['timeout'], 8)
        req = call.args[0]
        self.assertEqual(req.full_url, 'https://api.openai.com/v1/models')
        self.assertEqual(req.get_method(), 'GET')
        self.assertEqual(req.unredirected_hdrs['Authorization'], 'Bearer ' + NEXT)
        data = self.env.read_bytes()
        self.assertIn(f'GAM_DB_PASSWORD={OTHER}\r\n'.encode(), data)
        self.assertIn(b'OTHER_SETTING="a value # preserved"', data)
        self.assertIn(f'OPENAI_API_KEY={NEXT}\n'.encode(), data)
        self.assertIn(b'COPPER_KEY_EXPIRES=2099-05-04T00:00:00Z', data)
        self.assertEqual(data.count(b'OPENAI_API_KEY='), 1)
        self.assertNotIn(OLD.encode(), data)
        self.assertEqual(self.env.stat().st_mode & 0o777, 0o600)
        self.compose.assert_called_once()
        command, opts = self.compose.call_args.args[0], self.compose.call_args.kwargs
        self.assertEqual(command[-1], 'app')
        for flag in ('--no-deps', '--no-build', '--force-recreate', '--wait'):
            self.assertIn(flag, command)
        self.assertNotIn('OPENAI_API_KEY', opts['env'])
        self.assertNotIn('COPPER_KEY_EXPIRES', opts['env'])
        self.assertEqual(opts['stdout'], subprocess.DEVNULL)
        self.assertEqual(opts['stderr'], subprocess.DEVNULL)
        for value in [NEXT, OLD, HOST, OTHER]:
            self.assertNotIn(value, str(command))

    def test_default_date_and_read_only_status(self):
        now = datetime(2026,1,2,3,4,5,tzinfo=timezone.utc)
        self.assertEqual(rotation.expiry('',now),now+timedelta(days=30))
        self.assertIn('overdue', self.run_command('key-status'))
        self.assertEqual(self.env.read_bytes(), START)
        self.env.write_bytes(START.replace(b'2002-01-01T00:00:00Z', NEXT.encode()))
        self.assertIn('No valid', self.run_command('key-status'))
        self.env.write_text('GAM_DB_PASSWORD=fixture\n')
        self.assertIn('No local', self.run_command('key-status'))
        self.builder.assert_not_called()
        self.compose.assert_not_called()
        self.enter.assert_not_called()

    def test_validation_failure_does_not_replace_or_launch(self):
        for code in (301,401,403,429,500):
            self.reply.status = code
            self.assertIn('Validation failed', self.run_command(code=1))
        self.builder.return_value.open.side_effect = OSError(NEXT)
        self.assertIn('Validation failed', self.run_command(code=1))
        self.assertEqual(self.env.read_bytes(), START)
        self.compose.assert_not_called()

    def test_unsafe_input_no_echo_and_expired_date_stop_before_validation(self):
        for invalid in ('', OLD, NEXT+' ', NEXT+'\nINJECTED=bad', NEXT+'$ENV'):
            self.enter.return_value = invalid
            self.run_command(code=1)
        self.enter.return_value = NEXT
        self.date.return_value = '2001-01-01'
        self.run_command(code=1)
        self.enter.side_effect = lambda *_: warnings.warn('unavailable', rotation.getpass.GetPassWarning)
        self.assertIn('interactive', self.run_command(code=1))
        self.assertEqual(self.env.read_bytes(), START)
        self.builder.assert_not_called()
        self.compose.assert_not_called()

    def test_recreate_failure_restores_file_and_retries_without_exposing_errors(self):
        seen = []
        def fail_first(*args, **kwargs):
            seen.append(self.env.read_bytes())
            if len(seen) == 1:
                raise subprocess.CalledProcessError(1, [NEXT], stderr=OLD)
        self.compose.side_effect = fail_first
        self.assertIn('app were restored', self.run_command(code=1))
        self.assertIn(NEXT.encode(), seen[0])
        self.assertEqual(seen[1], START)
        self.assertEqual(self.env.read_bytes(), START)
        self.assertEqual(self.env.stat().st_mode & 0o777, 0o600)

    def test_failed_recovery_keeps_original_env_and_warns(self):
        self.compose.side_effect = subprocess.TimeoutExpired(NEXT,115,stderr=OLD)
        self.assertIn('App recovery failed',self.run_command(code=1))
        self.assertEqual(self.compose.call_count,2)
        self.assertEqual(self.env.read_bytes(), START)

    def test_concurrent_edit_is_preserved(self):
        changed = START+b'\nUNRELATED=change'
        def edit(*args, **kwargs):
            self.env.write_bytes(changed)
            result = MagicMock()
            result.__enter__.return_value = self.reply
            return result
        self.builder.return_value.open.side_effect = edit
        self.assertIn('changed', self.run_command(code=1))
        self.assertEqual(self.env.read_bytes(),changed)
        self.compose.assert_not_called()

    def test_does_not_follow_a_link_or_touch_its_target(self):
        elsewhere = self.root / 'other'
        self.env.rename(elsewhere)
        self.env.symlink_to(elsewhere)
        self.run_command(code=1)
        self.assertEqual(elsewhere.read_bytes(),START)
        self.enter.assert_not_called()


if __name__ == '__main__':
    unittest.main()
