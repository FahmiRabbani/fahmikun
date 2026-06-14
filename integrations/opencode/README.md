# Fahmikun OpenCode Integration

This integration provides custom tools for the **OpenCode** AI coding agent, allowing it to interact with your Fahmikun environment (todos, email, cookbook).

## Installation

1. Install `opencode-ai` globally on your system:
   ```bash
   npm install -g opencode-ai
   ```

2. Download and extract the tools bundle into `~/.config/opencode/`:
   ```bash
   # Create tools directory
   mkdir -p ~/.config/opencode/

   # Download the zip file from your Fahmikun instance
   curl -fsSL -H "Authorization: Bearer YOUR_FAHMIKUN_API_TOKEN" "YOUR_FAHMIKUN_URL/api/opencode/plugin.zip" -o /tmp/fahmikun-opencode-integration.zip

   # Extract into ~/.config/opencode/
   python3 -m zipfile -e /tmp/fahmikun-opencode-integration.zip ~/.config/opencode/
   ```

3. OpenCode will automatically load the tools from `~/.config/opencode/tools/` when running commands or starting a chat.

## Usage

Configure your environment variables:
```bash
export FAHMIKUN_URL="YOUR_FAHMIKUN_URL"
export FAHMIKUN_API_TOKEN="YOUR_FAHMIKUN_API_TOKEN"
```

Start the OpenCode CLI in your terminal:
```bash
opencode
```
Or run commands directly.
