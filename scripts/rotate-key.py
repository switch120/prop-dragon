"""Local interactive OpenAI key replacement for the native studio."""
from datetime import date, datetime, time, timedelta, timezone
import fcntl
import getpass
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
from urllib import request
import warnings

ROOT = Path(__file__).resolve().parent.parent
MODELS = 'https://api.openai.com/v1/models'
KEY = 'OPENAI_API_KEY'
EXPIRY = 'COPPER_KEY_EXPIRES'
FORMAT = '%Y-%m-%dT%H:%M:%SZ'
UTC = timezone.utc


class RotationError(Exception):
    """Only fixed, credential-free guidance may be displayed."""


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def validate(candidate):
    # Keep authorization off any redirected request, even if handler policy changes.
    req = request.Request(MODELS, method='GET')
    req.add_unredirected_header('Authorization', 'Bearer ' + candidate)
    try:
        opener = request.build_opener(request.ProxyHandler({}), NoRedirect())
        with opener.open(req, timeout=8) as response:
            if response.status == 200 and response.geturl() == MODELS:
                return
    except Exception:
        pass  # Never relay request details, provider error text or headers.
    raise RotationError('Validation failed. Check the key, model-list access and direct HTTPS connectivity.')


def expiry(raw, now):
    if not raw:
        return now + timedelta(days=30)
    try:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', raw):
            value = datetime.combine(date.fromisoformat(raw), time.min, tzinfo=UTC)
            if value > now:
                return value
    except ValueError:
        pass
    raise RotationError('Choose a future date in YYYY-MM-DD format.')


def read_config(path):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as src:
        info = os.fstat(src.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
            raise RotationError('Expected a private, regular providers.env owned by this user.')
        return src.read()


def fields(data):
    """Keep unrelated lines byte-for-byte. Refuse ambiguous multiline assignments."""
    keep = []
    found = {}
    for line in data.decode('utf-8').splitlines(keepends=True):
        body = line.strip()
        if not body or body.startswith('#'):
            keep.append(line)
            continue
        match = re.fullmatch(r'(?:export\s+)?([\w.-]+)\s*(?:[=:]\s*(.*))?', body)
        if not match:
            raise RotationError('Review the format of providers.env. Use one assignment per line.')
        name, value = match.groups()
        value = value or ''
        if value.startswith(("'", '"')):
            quoted = re.fullmatch(r"""(['"])((?:\\.|(?!\1).)*)\1\s*(?:#.*)?""", value)
            if not quoted:
                raise RotationError('Use single-line values in providers.env before rotating.')
            value = quoted[2]
        else:
            value = re.split(r'\s+#', value, maxsplit=1)[0].strip()
        if name in (KEY, EXPIRY):
            found[name] = value
        else:
            keep.append(line)
    return found, ''.join(keep).encode('utf-8')


def replace(path, data):
    # Same-directory staging prevents a partially written provider file.
    fd, temp = tempfile.mkstemp(prefix='.rotation-', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as out:
            os.fchmod(out.fileno(), 0o600)
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def current_data(path):
    try:
        return read_config(path)
    except FileNotFoundError:
        return b''


def rotate(path, now):
    old = current_data(path)
    current, retained = fields(old)
    # Python otherwise falls back to echoing the secret on some terminals.
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        candidate = getpass.getpass('New OpenAI API key (hidden): ')
    if not re.fullmatch(r'[A-Za-z0-9._~-]{16,1024}', candidate) or candidate == current.get(KEY):
        raise RotationError('Enter a different API key without spaces or quotes.')
    raw = input('Local rotation date YYYY-MM-DD at 00:00 UTC [in 30 days]: ').strip()
    stamp = expiry(raw, now).strftime(FORMAT)
    validate(candidate)
    if retained and not retained.endswith(b'\n'):
        retained += b'\n'
    new = retained + f'{KEY}={candidate}\n{EXPIRY}={stamp}\n'.encode()
    if current_data(path) != old:
        raise RotationError('providers.env changed during validation. Retry with the updated file.')
    replace(path, new)
    print('Restart the native studio to use the new key. Next local rotation due', stamp)
    print('Verify the app, then revoke the prior key separately in the OpenAI dashboard.')


def status(path, now):
    if not path.exists():
        print('No local OpenAI key configured.')
        return
    current, _ = fields(read_config(path))
    if not current.get(KEY):
        print('No local OpenAI key configured.')
        return
    try:
        due = datetime.strptime(current.get(EXPIRY, ''), FORMAT).replace(tzinfo=UTC)
    except ValueError:
        print('Local OpenAI key configured. No valid UTC rotation date.')
        return
    state = 'Rotation overdue' if due <= now else 'Rotation due'
    print('Local OpenAI key configured.', state, due.strftime(FORMAT))


def main(command, root=ROOT):
    state = Path(os.environ.get('PD_NATIVE_HOME', root / '.local'))
    path = state / 'providers.env'
    now = datetime.now(UTC).replace(microsecond=0)
    try:
        if command == 'key-status' and not state.exists():
            print('No local OpenAI key configured.')
            return 0
        fd = os.open(state, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
        try:
            info = os.fstat(fd)
            if info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise RotationError('The local configuration directory must be private and owned by this user.')
            lock = fcntl.LOCK_EX if command == 'rotate-key' else fcntl.LOCK_SH
            fcntl.flock(fd, lock | fcntl.LOCK_NB)
            if command == 'key-status':
                status(path, now)
            elif command == 'rotate-key':
                rotate(path, now)
            else:
                raise RotationError('Use ./gam rotate-key or ./gam key-status.')
        finally:
            os.close(fd)
    except RotationError as error:
        print(str(error), file=sys.stderr)
    except (getpass.GetPassWarning, EOFError, KeyboardInterrupt):
        print('Cancelled. Use an interactive terminal with hidden input.', file=sys.stderr)
    except BlockingIOError:
        print('Another rotation is running. Try again later.', file=sys.stderr)
    except FileNotFoundError:
        print('Local installation missing. Open Prop Dragon Desktop first.', file=sys.stderr)
    except Exception:
        print('Could not complete the key operation. Check local configuration and permissions.', file=sys.stderr)
    else:
        return 0
    return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) == 2 else ''))
