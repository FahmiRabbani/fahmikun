import { tool } from "@opencode-ai/plugin";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const list = tool({
  description: "List the user's tasks/todos.",
  args: {},
  async execute() {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" todos list`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const add = tool({
  description: "Add a new task/todo with the given title.",
  args: {
    title: tool.schema.string().describe("The description/title of the task to add")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" todos add ${JSON.stringify(args.title)}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});
