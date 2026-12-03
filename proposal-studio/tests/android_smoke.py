"""Exercise the offline Android activity and its native client-kit export."""
import io
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET
import zipfile


def adb(*args, timeout=35):
    return subprocess.run(["adb", *args], check=True, capture_output=True, timeout=timeout).stdout


def nodes():
    adb("shell", "uiautomator", "dump", "/sdcard/latif-qa.xml")
    return list(ET.fromstring(adb("shell", "cat", "/sdcard/latif-qa.xml")).iter("node"))


def wait_until(action, timeout=90):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        try:
            result = action()
            if isinstance(result, ET.Element) or result:
                return result
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, ET.ParseError):
            pass
        time.sleep(2)
    raise RuntimeError("Timed out waiting for " + action.__name__)


def request_export(button_id):
    package = "com.latif.proposalstudio.debug"
    pid = wait_until(lambda: adb("shell", "pidof", "-s", package).decode().strip())
    socket = "localabstract:webview_devtools_remote_" + pid
    port = adb("forward", "tcp:0", socket).decode().strip()
    try:
        subprocess.run(["node", str(Path(__file__).with_name("android_webview.mjs")), port, button_id],
                       check=True, timeout=80)
    finally:
        adb("forward", "--remove", "tcp:" + port)

def save_button():
    return next((node for node in nodes()
                 if node.get("package", "").endswith("documentsui")
                 and (node.get("resource-id", "").endswith("/action_menu_save")
                      or node.get("text", "").strip().lower() == "save")), None)


def tap(node):
    coordinates = list(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    if len(coordinates) != 4:
        raise ValueError(f"Android UI node has invalid bounds: {node.attrib}")
    left, top, right, bottom = coordinates
    adb("shell", "input", "tap", str((left + right) // 2), str((top + bottom) // 2))


def saved_file(filename):
    result = adb("shell", "find", "/sdcard/Download", "-name", filename)
    path = next(iter(result.decode().splitlines()), None)
    return adb("exec-out", "cat", path) if path else None


def main():
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    adb("shell", "am", "start", "-W", "-n",
        "com.latif.proposalstudio.debug/com.latif.proposalstudio.MainActivity")
    request_export("export")
    tap(wait_until(save_button))
    with zipfile.ZipFile(io.BytesIO(wait_until(lambda: saved_file("Afterlight-Client-Kit*.zip")))) as archive:
        assert archive.testzip() is None
        assert archive.read("Proposal.pdf").startswith(b"%PDF-")
        assert b"Meridian Hall" in archive.read("Experience.html")
    request_export("download-lmf")
    tap(wait_until(save_button))
    lmf = wait_until(lambda: saved_file("Afterlight.lmf.html")).decode("utf-8")
    assert 'name="latif-format" content="lmf/1"' in lmf
    assert "Meridian Hall" in lmf
    assert 'href="Proposal.pdf"' not in lmf
    print("Android saved the client kit and standalone LMF while offline.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        for node in nodes():
            if node.get("text") or node.get("content-desc"):
                print(node.attrib)
        print(adb("shell", "dumpsys", "window", "windows").decode().split("mCurrentFocus=")[-1].splitlines()[0])
        raise
