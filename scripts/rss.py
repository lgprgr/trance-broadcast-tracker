"""Read bounded, untrusted RSS with the runner's standard XML parser."""
import json
import re
import sys
import xml.etree.ElementTree as ET

raw = sys.stdin.buffer.read()
if re.search(br"<!\s*(?:DOCTYPE|ENTITY)", raw, re.I) or b"\x00" in raw:
    sys.exit(1)

root = ET.fromstring(raw)
channel = root.find("channel")
if root.tag != "rss" or channel is None:
    sys.exit(1)


def field(item, tag):
    return (item.findtext(tag) or "").strip()


def episode(item):
    audio = item.find("enclosure")
    return dict(title=field(item, "title"), guid=field(item, "guid"),
                published=field(item, "pubDate"), link=field(item, "link"),
                duration=field(item, "{*}duration"), description=field(item, "description"),
                content=field(item, "{*}encoded"), summary=field(item, "{*}summary"),
                media=audio.attrib if audio is not None else {})


print(json.dumps(dict(title=field(channel, "title"), author=field(channel, "{*}author"),
                      items=[episode(x) for x in channel.findall("item")[:24]])))
