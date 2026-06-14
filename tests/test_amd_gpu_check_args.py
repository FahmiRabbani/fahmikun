import subprocess
from pathlib import Path
import pytest
from core.platform_compat import find_bash

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "check-docker-amd-gpu.sh"
BASH = find_bash()


@pytest.mark.skipif(BASH is None, reason="bash not found")
def test_amd_gpu_check_rejects_unknown_extra_arg_before_diagnostics():
    proc = subprocess.run(
        [BASH, str(SCRIPT), "--bad-option"],
        capture_output=True,
        text=True,
        check=False,
    )

    assert proc.returncode == 1
    assert "Unknown option: --bad-option" in proc.stderr


@pytest.mark.skipif(BASH is None, reason="bash not found")
def test_amd_gpu_check_shell_syntax():
    subprocess.run([BASH, "-n", str(SCRIPT)], check=True)
