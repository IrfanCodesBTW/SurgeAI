# Human steps

Everything here needs your decision or account; none was executed by the agent.

1. **Review the cleanup branch.**
   ```sh
   git switch chore/repo-cleanup
   git log --oneline main..HEAD
   git diff main...HEAD --stat
   ```

2. **Run the gate yourself.**
   ```sh
   make check        # includes make clean-check
   make smoke        # against a running image or the Render URL
   ```

3. **Push and open the PR.**
   ```sh
   git push -u origin chore/repo-cleanup
   gh pr create --fill --base main
   ```

4. **Optional history work.** Read `HISTORY_FINDINGS.md`. No secrets were found. Do not rewrite history unless clone size becomes a real problem and you accept the consequences.

5. **Re-deploy if you merge.** The production image changed: tests, seed data, raw weather, dev scripts and docs are no longer copied. Build and smoke-test before promoting:
   ```sh
   docker build -t surge-ai:clean .
   BASE_URL=https://<service> make smoke
   ```
   Render/Vercel pick up the merged commit automatically.

6. **Keep the gate active.** Ensure the `verify` CI job stays required in branch protection; it now runs `python3 scripts/clean_check.py` before setup.
