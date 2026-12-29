# Set up Gumball

Instructions for a coding agent. Gumball counts the tokens this person's AI agents use. Setup links this computer to their account, uploads usage totals, and adds a hook to the Claude Code settings that keeps the totals up to date.

1. Check that `node --version` is 22.13 or later. If it is not, stop and tell the person.
2. Run this in the background, because it waits up to 10 minutes for an approval:

   ```
   npx gumballs setup
   ```
3. It opens a browser and prints a link and a code. Show the person both, and ask them to check the code and approve the login. Only they may approve it, so do not open or approve the link yourself.
4. When the command ends, tell them whether setup is finished, or show them the error.

Only token counts and details such as the model, the hour and the computer's name are sent, never prompts, answers, code or file names. To show exactly which totals would be sent, without sending anything, run `npx gumballs sync --dry-run --json`.
