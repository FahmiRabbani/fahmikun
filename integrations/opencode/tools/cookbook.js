import { tool } from "@opencode-ai/plugin";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const tasks = tool({
  description: "List background model tasks (downloads, serves) tracked in the Cookbook.",
  args: {},
  async execute() {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" cookbook tasks`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const servers = tool({
  description: "List the configured servers for the Cookbook.",
  args: {},
  async execute() {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" cookbook servers`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const cached = tool({
  description: "List downloaded/cached models on a configured server (or local host if omitted).",
  args: {
    host: tool.schema.string().optional().describe("Server hostname or alias to list cached models from")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const hostArg = args.host ? ` ${JSON.stringify(args.host)}` : "";
      const output = execSync(`python3 "${scriptPath}" cookbook cached${hostArg}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const presets = tool({
  description: "List saved serving presets in the Cookbook.",
  args: {},
  async execute() {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" cookbook presets`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const preset = tool({
  description: "Launch a saved serving preset by name.",
  args: {
    name: tool.schema.string().describe("The exact name of the serving preset to launch")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" cookbook preset ${JSON.stringify(args.name)}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const output = tool({
  description: "Get the stdout/stderr log output of a running serve or download task pane.",
  args: {
    session_id: tool.schema.string().describe("The tmux sessionId (e.g. serve-XXXX) of the task"),
    tail: tool.schema.number().optional().describe("How many lines to tail (default 400)")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const tailArg = args.tail !== undefined ? ` ${args.tail}` : "";
      const output = execSync(`python3 "${scriptPath}" cookbook output ${JSON.stringify(args.session_id)}${tailArg}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const serve = tool({
  description: "Launch a custom LLM/image model server on a host with a specific command.",
  args: {
    repo_id: tool.schema.string().describe("The HuggingFace repository ID (e.g. Qwen/Qwen2.5-Coder-7B-Instruct)"),
    cmd: tool.schema.string().describe("The serving command line to execute inside tmux"),
    remote_host: tool.schema.string().optional().describe("Target remote host to run the server on (local if omitted)")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const hostArg = args.remote_host ? ` ${JSON.stringify(args.remote_host)}` : "";
      const output = execSync(`python3 "${scriptPath}" cookbook serve ${JSON.stringify(args.repo_id)} ${JSON.stringify(args.cmd)}${hostArg}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const adopt = tool({
  description: "Adopt an externally started tmux session into the Cookbook database for tracking.",
  args: {
    session_id: tool.schema.string().describe("The tmux session name to adopt"),
    model: tool.schema.string().describe("The model repo_id or identifier associated with it"),
    host: tool.schema.string().optional().describe("Hostname/IP of the target machine"),
    port: tool.schema.number().optional().describe("Port the server is listening on")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      let cmdStr = `python3 "${scriptPath}" cookbook adopt ${JSON.stringify(args.session_id)} ${JSON.stringify(args.model)}`;
      if (args.host) cmdStr += ` ${JSON.stringify(args.host)}`;
      if (args.port) cmdStr += ` ${args.port}`;
      const output = execSync(cmdStr, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});

export const stop = tool({
  description: "Stop a running model serve or download session by its sessionId.",
  args: {
    session_id: tool.schema.string().describe("The session ID of the task to stop")
  },
  async execute(args) {
    try {
      const scriptPath = join(__dirname, "../scripts/fahmikun_api.py");
      const output = execSync(`python3 "${scriptPath}" cookbook stop ${JSON.stringify(args.session_id)}`, { encoding: "utf-8" });
      return output;
    } catch (err) {
      return `Error: ${err.stderr || err.message}`;
    }
  }
});
