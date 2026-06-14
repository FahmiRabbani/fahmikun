# Fahmikun Codex Integration

This directory contains the Codex plugin/skill bundle for Fahmikun.

## User Flow

1. Open Fahmikun Settings > Integrations.
2. Add a Codex Agent.
3. Copy the full setup commands shown after the generated token.
4. Toggle the tools Codex is allowed to use.
5. Configure the terminal Codex session:

```bash
export FAHMIKUN_URL=http://your-fahmikun-host:7000
export FAHMIKUN_API_TOKEN=ody_generated_token
mkdir -p ~/plugins
curl -fsSL -H "Authorization: Bearer $FAHMIKUN_API_TOKEN" "$FAHMIKUN_URL/api/codex/plugin.zip" -o /tmp/fahmikun-codex-plugin.zip
python3 -m zipfile -e /tmp/fahmikun-codex-plugin.zip ~/plugins
python3 - <<'PY'
import json
from pathlib import Path

p = Path.home() / ".agents" / "plugins" / "marketplace.json"
p.parent.mkdir(parents=True, exist_ok=True)
if p.exists():
    data = json.loads(p.read_text())
else:
    data = {"name": "personal", "interface": {"displayName": "Personal"}, "plugins": []}

data.setdefault("name", "personal")
data.setdefault("interface", {}).setdefault("displayName", "Personal")
plugins = data.setdefault("plugins", [])
entry = {
    "name": "fahmikun",
    "source": {"source": "local", "path": "./plugins/fahmikun"},
    "policy": {"installation": "AVAILABLE", "authentication": "ON_INSTALL"},
    "category": "Productivity",
}
data["plugins"] = [item for item in plugins if item.get("name") != "fahmikun"] + [entry]
p.write_text(json.dumps(data, indent=2) + "\n")
PY
codex plugin add fahmikun@personal
```

6. Verify:

```bash
python3 ~/plugins/fahmikun/scripts/fahmikun_api.py capabilities
```

Codex must use `/api/codex/*` endpoints. SSH, Docker, direct Python imports, database queries, and MCP internals bypass Fahmikun Settings and must not be used for user data access.
