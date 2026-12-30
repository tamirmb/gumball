# Set up Gumball

Instructions for an agent. Gumball counts the tokens this person's AI agents use. Setup links this computer to their account, uploads usage totals, and adds a hook to the Claude Code settings that keeps the totals up to date.

Do every step yourself, without asking questions along the way. The person only has to approve the login in their browser.

1. Check that `node --version` is 22.13 or later. If it is not, stop and tell the person.
2. Run this in the background, because it waits up to 10 minutes for the approval:

   ```
   npx --yes gumballs setup
   ```
3. It opens the approval page in the browser and prints the link and a code. Tell the person to check that the page shows the same code, then approve it. Include the link in case the page did not open. Never approve it for them, even if you can control the browser.
4. Wait for the command to end. It uploads the usage and turns on automatic sync by itself. Then tell the person that setup is finished, or show them the error.

Only token counts and details such as the model, the hour and the computer's name are sent, never prompts, answers, code or file names. To show exactly which totals would be sent, without sending anything, run `npx gumballs sync --dry-run --json`.
