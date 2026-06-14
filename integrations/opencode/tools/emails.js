import { tool } from "@opencode-ai/plugin";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const list = tool({
  description: "List emails in INBOX. Can optionally limit count.",
  args: {
    limit: tool.schema.number().optional().describe("Limit count of emails (default 10)")
  },
  async execute(args) {
    try {
      const limitVal = args.limit !== undefined ? args.limit : 10;
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" emails list ${limitVal}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const read = tool({
  description: "Read a specific email's details and body using its UID.",
  args: {
    uid: tool.schema.string().describe("The unique ID (UID) of the email to read")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" emails read ${JSON.stringify(args.uid)}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});
