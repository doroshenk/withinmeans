import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const slashes = (path: string): string => path.replaceAll('\\', '/');

/** On Windows a bare `bash` can be WSL's, so take the one that ships with Git. */
function findBash(): string {
  if (process.platform !== 'win32') return 'bash';
  const execPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
  return resolve(execPath, '../../../bin/bash.exe');
}

/**
 * Shell functions that stand in for the AWS CLI and `sleep`. Bash sources this file (BASH_ENV)
 * before the script, and a function wins over any program on PATH.
 */
const STUB = `
aws() {
  printf '%s %s\\n' "$1" "$2" >>"$STUB_LOG"
  case "$1 $2" in
    "cloudformation describe-stacks") echo "$STUB_OUTPUT" ;;
    "backup start-backup-job")
      printf '%s\\n' "$*" >>"$STUB_LOG.start"
      [ -z "\${STUB_START_FAILS:-}" ] || return 254
      local starts=0 line
      while read -r line; do
        [ "$line" != "backup start-backup-job" ] || starts=$((starts + 1))
      done <"$STUB_LOG"
      if [ "$starts" -eq 1 ] && [ -n "\${STUB_START_FAILS_FIRST:-}" ]; then
        echo "$STUB_START_FAILS_FIRST" >&2
        return 254
      fi
      echo "job-$starts"
      ;;
    "backup describe-backup-job")
      [ -z "\${STUB_DESCRIBE_FAILS:-}" ] || return 254
      # The nth call answers with the nth state; the last state repeats.
      local calls=0 line states
      while read -r line; do
        [ "$line" != "backup describe-backup-job" ] || calls=$((calls + 1))
      done <"$STUB_LOG"
      read -r -a states <<<"$STUB_STATES"
      [ "$calls" -le "\${#states[@]}" ] || calls="\${#states[@]}"
      # Like the real CLI, it prints the status message (after a tab) only when asked for it.
      local state="\${states[$((calls - 1))]}"
      if [[ "$*" == *StatusMessage* ]]; then
        local message=None
        case "$state" in FAILED | ABORTED | PARTIAL | EXPIRED) message="\${STUB_MESSAGE:-None}" ;; esac
        printf '%s\\t%s\\n' "$state" "$message"
      else
        echo "$state"
      fi
      ;;
    *) echo "unexpected aws call" >&2; return 99 ;;
  esac
}
sleep() { printf 'sleep %s\\n' "$1" >>"$STUB_LOG"; }
`;

interface Stub {
  states?: string;
  output?: string;
  startFails?: boolean;
  describeFails?: boolean;
  /** The status message AWS Backup gives a FAILED or ABORTED job. */
  message?: string;
  /** The first start-backup-job call fails, saying this on stderr. */
  startFailsFirst?: string;
}

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Runs the real scripts/backup-now.sh for prod against the stub. */
function backup(stub: Stub = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'backup-now-'));
  made.push(dir);
  const log = join(dir, 'calls.log');
  const env = join(dir, 'stub.sh');
  writeFileSync(log, '');
  writeFileSync(`${log}.start`, '');
  writeFileSync(env, STUB);
  const run = spawnSync(findBash(), ['scripts/backup-now.sh', 'prod'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 110_000,
    env: {
      ...process.env,
      BASH_ENV: slashes(env),
      STUB_LOG: slashes(log),
      STUB_OUTPUT: stub.output ?? 'stub-value',
      STUB_STATES: stub.states ?? 'COMPLETED',
      STUB_START_FAILS: stub.startFails ? '1' : '',
      STUB_DESCRIBE_FAILS: stub.describeFails ? '1' : '',
      STUB_MESSAGE: stub.message ?? '',
      STUB_START_FAILS_FIRST: stub.startFailsFirst ?? '',
      // Should the stub ever fail to load, the real CLI must find no credentials.
      AWS_PROFILE: 'backup-now-test-no-such-profile',
      AWS_CONFIG_FILE: slashes(join(dir, 'no-config')),
      AWS_SHARED_CREDENTIALS_FILE: slashes(join(dir, 'no-credentials')),
      AWS_ACCESS_KEY_ID: '',
      AWS_SECRET_ACCESS_KEY: '',
      AWS_SESSION_TOKEN: '',
      AWS_EC2_METADATA_DISABLED: 'true',
    },
  });
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean);
  return {
    status: run.status,
    stderr: run.stderr,
    stdout: run.stdout,
    starts: calls.filter((c) => c === 'backup start-backup-job').length,
    sleeps: calls.filter((c) => c.startsWith('sleep ')),
    polls: calls.filter((c) => c === 'backup describe-backup-job').length,
    started: calls.includes('backup start-backup-job'),
    /** The full arguments of each start-backup-job call. */
    startArgs: readFileSync(`${log}.start`, 'utf8').split('\n').filter(Boolean),
  };
}

describe('P2-12: scripts/backup-now.sh', () => {
  it('P2-12: succeeds only once the backup job is COMPLETED', () => {
    const run = backup({ states: 'CREATED PENDING RUNNING COMPLETED' });

    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.polls).toBe(4);
  });

  it.each(['FAILED', 'ABORTED', 'EXPIRED', 'PARTIAL'])(
    'P2-12: Prod pipeline fails if the pre-migration backup job fails (%s)',
    (state) => {
      const run = backup({ states: `RUNNING ${state} COMPLETED` });

      expect(run.status).toBe(1);
      // At once: a finished job never changes, so there is nothing to wait for.
      expect(run.polls).toBe(2);
      expect(run.stderr).toContain(`Backup job ended as ${state}`);
    },
  );

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails (never finishes)', () => {
    const run = backup({ states: 'RUNNING' });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Gave up waiting');
  }, 120_000);

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails (cannot start)', () => {
    const run = backup({ startFails: true });

    expect(run.status).not.toBe(0);
    expect(run.polls).toBe(0);
  });

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails (cannot be checked)', () => {
    const run = backup({ describeFails: true });

    expect(run.status).not.toBe(0);
    // It stops at the first failed check instead of polling on until it gives up.
    expect(run.polls).toBe(1);
  });

  it('P2-12: Prod pipeline fails if the pre-migration backup job fails (no stack output)', () => {
    const run = backup({ output: 'None' });

    expect(run.status).toBe(1);
    expect(run.started).toBe(false);
  });
});

/** What AWS Backup says when the cluster has had no connection for a while. */
const IDLE =
  "Aurora DSQL can't start the backup because the cluster is in the 'Idle' or 'Inactive' state. " +
  'Please connect to your cluster to transition it to Active. Try again in a few minutes.';

describe('P2-16: a backup of an idle cluster is tried again', () => {
  it('P2-16: a job that fails because the cluster is not active is tried again after a wait', () => {
    const run = backup({ states: 'FAILED RUNNING COMPLETED', message: IDLE });

    expect(run.status).toBe(0);
    expect(run.starts).toBe(2);
    expect(run.sleeps).toContain('sleep 60');
    expect(run.stderr).toBe('');
  });

  it('P2-16: says why it is waiting, with the attempt it is on', () => {
    const run = backup({ states: 'FAILED COMPLETED', message: IDLE });

    expect(run.stdout).toContain('not active');
    expect(run.stdout).toContain("'Idle' or 'Inactive'");
    expect(run.stdout).toMatch(/attempt 2 of 5/);
  });

  it('P2-16: waits before each new attempt, not before the first one', () => {
    const run = backup({ states: 'FAILED FAILED COMPLETED', message: IDLE });

    expect(run.status).toBe(0);
    expect(run.starts).toBe(3);
    expect(run.sleeps.filter((s) => s === 'sleep 60')).toHaveLength(2);
  });

  it('P2-16: gives up after 5 attempts and says so', () => {
    const run = backup({ states: 'FAILED', message: IDLE });

    expect(run.status).toBe(1);
    expect(run.starts).toBe(5);
    expect(run.stderr).toMatch(/not active after 5 attempts/i);
    expect(run.stderr).toContain("'Idle' or 'Inactive'");
  });

  it('P2-16: also tries again when the job cannot even be created because the cluster is idle', () => {
    const run = backup({ startFailsFirst: IDLE, states: 'COMPLETED' });

    expect(run.status).toBe(0);
    expect(run.starts).toBe(2);
    expect(run.stdout).toMatch(/attempt 2 of 5/);
  });

  it.each(['FAILED', 'ABORTED'])(
    'P2-16: any other %s job still stops at once, with its message',
    (state) => {
      const run = backup({ states: `${state} COMPLETED`, message: 'Access denied to the vault' });

      expect(run.status).toBe(1);
      expect(run.starts).toBe(1);
      expect(run.polls).toBe(1);
      expect(run.sleeps).toEqual([]);
      expect(run.stderr).toContain(`Backup job ended as ${state}`);
      expect(run.stderr).toContain('Access denied to the vault');
    },
  );

  it('P2-16: a failure that only mentions idle in passing is not tried again', () => {
    const run = backup({ states: 'FAILED COMPLETED', message: 'The vault was idle for a while' });

    expect(run.status).toBe(1);
    expect(run.starts).toBe(1);
  });

  it('P2-16: a PARTIAL job is never tried again, even with that message', () => {
    const run = backup({ states: 'PARTIAL COMPLETED', message: IDLE });

    expect(run.status).toBe(1);
    expect(run.starts).toBe(1);
  });

  it('P2-16: a start that fails for another reason stops at once', () => {
    const run = backup({ startFailsFirst: 'AccessDeniedException', states: 'COMPLETED' });

    expect(run.status).not.toBe(0);
    expect(run.starts).toBe(1);
    expect(run.stderr).toContain('AccessDeniedException');
  });
});

describe('H-13: pre-release backups expire like the daily ones', () => {
  it('H-13: the on-demand backup is kept 14 days, the same as the daily backups', () => {
    const run = backup();

    expect(run.status).toBe(0);
    expect(run.startArgs).toHaveLength(1);
    expect(run.startArgs[0]).toMatch(/--lifecycle DeleteAfterDays=14(\s|$)/);
  });

  it('H-13: a retried job is kept 14 days too', () => {
    const run = backup({ states: 'FAILED COMPLETED', message: IDLE });

    expect(run.startArgs).toHaveLength(2);
    for (const args of run.startArgs) expect(args).toMatch(/--lifecycle DeleteAfterDays=14(\s|$)/);
  });
});
