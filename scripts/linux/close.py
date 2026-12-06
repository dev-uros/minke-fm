"""Presses the window's close button, the way a window manager would: Xvfb has
none, so this sends the WM_DELETE_WINDOW message itself. Exits 1 if no window
of that name is on screen."""
import sys
from Xlib import X, display, protocol

d = display.Display()
PROTOCOLS = d.intern_atom("WM_PROTOCOLS")
DELETE = d.intern_atom("WM_DELETE_WINDOW")

def find(window):
    try:
        mapped = window.get_attributes().map_state == X.IsViewable
        if mapped and window.get_wm_name() == sys.argv[1] and DELETE in (window.get_wm_protocols() or []):
            return window
        for child in window.query_tree().children:
            found = find(child)
            if found: return found
    except Exception:
        pass

window = find(d.screen().root)
if not window:
    print("no window"); sys.exit(1)
event = protocol.event.ClientMessage(window=window, client_type=PROTOCOLS, data=(32, [DELETE, X.CurrentTime, 0, 0, 0]))
window.send_event(event)
d.sync()
print("close sent")
