import pytest
from fastapi.testclient import TestClient
from routes.pty_routes import _is_allowed, setup_pty_routes
from fastapi import FastAPI

def test_is_allowed_commands():
    # Allowed binaries
    assert _is_allowed("opencode") is True
    assert _is_allowed("bash") is True
    assert _is_allowed("powershell") is True
    assert _is_allowed("cmd") is True
    
    # Allowed command with arguments
    assert _is_allowed("bash -c 'echo hi'") is True
    assert _is_allowed("powershell.exe -ExecutionPolicy Bypass") is True
    
    # Disallowed commands
    assert _is_allowed("rm -rf /") is False
    assert _is_allowed("curl http://example.com") is False
    assert _is_allowed("wget http://example.com") is False
    assert _is_allowed("cat /etc/passwd") is False

def test_websocket_rejection():
    app = FastAPI()
    app.include_router(setup_pty_routes())
    client = TestClient(app)
    
    from fastapi.websockets import WebSocketDisconnect
    with client.websocket_connect("/ws/pty?command=curl") as websocket:
        data = websocket.receive_text()
        assert "Command not allowed" in data
        with pytest.raises(WebSocketDisconnect) as exc_info:
            websocket.receive_text()
        assert exc_info.value.code == 1008
