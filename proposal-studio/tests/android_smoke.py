"""Exercise the offline Android activity and its native client-kit export."""
import io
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
            if result:
                return result
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired, ET.ParseError):
            pass
        time.sleep(2)
    raise RuntimeError("Timed out waiting for " + action.__name__)


def export_button():
    return next((node for node in nodes()
                 if "Export client kit" in (node.get("text"), node.get("content-desc"))), None)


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


def saved_kit():
    result = adb("shell", "find", "/sdcard/Download", "-name", "Afterlight-Client-Kit*.zip")
    path = next(iter(result.decode().splitlines()), None)
    return adb("exec-out", "cat", path) if path else None


def main():
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("shell", "svc", "wifi", "disable")
    adb("shell", "svc", "data", "disable")
    adb("shell", "am", "start", "-W", "-n",
        "com.latif.proposalstudio.debug/com.latif.proposalstudio.MainActivity")
    tap(wait_until(export_button))
    tap(wait_until(save_button))
    with zipfile.ZipFile(io.BytesIO(wait_until(saved_kit))) as archive:
        assert archive.testzip() is None
        assert archive.read("Proposal.pdf").startswith(b"%PDF-")
        assert b"Meridian Hall" in archive.read("Experience.html")
    print("Android opened offline, invoked the system picker and saved a readable client kit.")


if __name__ == "__main__":
    main()
