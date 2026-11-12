/** Plain-language explanations for preview, compile and build errors. */
export function fixHints(message: string): string[] {
  const m = message.toLowerCase();
  const hints: string[] = [];
  if (m.includes("not defined") || m.includes("is not a function"))
    hints.push("A name is misspelled or a script loads in the wrong order. Check the spelling or move the <script> tag lower.");
  if (m.includes("unexpected token") || m.includes("syntax"))
    hints.push("There's a typo in the code, like a missing bracket, quote or comma, near the line shown.");
  if (m.includes("null") || m.includes("undefined"))
    hints.push("The code looks for something on the page that isn't there yet. Check the element id, or run the code after the page loads.");
  if (m.includes("cors") || m.includes("fetch") || m.includes("network"))
    hints.push("A file or address from another website was blocked. Copy the file into the project instead.");
  if (m.includes("discriminator") || m.includes("expected '"))
    hints.push("The app sent a request the server doesn't understand. The action name or data doesn't match what the server accepts.");
  if (m.includes("could not resolve") || m.includes("cannot find module") || m.includes("failed to resolve"))
    hints.push("A file or package the code imports is missing. Create the file or fix the import path.");
  if ((m.includes("credit") && !m.includes("refunded")) || m.includes("402"))
    hints.push("You're out of credits. Buy more or wait for the daily refill.");
  if (m.includes("cut off")) hints.push("Ask for one change at a time, or switch to Deep thinking for big changes.");
  if (m.includes("couldn't be read") || m.includes("unexpected format"))
    hints.push("Send the same request again. Nothing was changed and no credits were used.");
  if (m.includes("429") || m.includes("rate limit") || m.includes("busy") || m.includes("503"))
    hints.push("The AI was busy. Wait a moment and try again, or switch to Deep thinking.");
  if (!hints.length) hints.push("Tap 'Try to fix' and Pellux will find the cause, or open the code and look near the line mentioned.");
  return hints;
}
