"""Writes a merge-only GTM container import file for the asha site's dataLayer events.
Copied from ~/Projects/disha-trails/research/gtm/generate-events.py (2026-12-17). Changes: no
sign_up event (asha has no form), and the measurement ID is an argument. Run from the repo root:
    python3 gtm/generate-events.py G-XXXXXXXXXX > gtm/asha-events.json
IDs start at 100 so they don't clash with an existing container. See docs/analytics.md.
"""
import json
import re
import sys

ACCOUNT = "0"
CONTAINER = "0"
PUBLIC_ID = "GTM-PL4XRC7S"
if len(sys.argv) != 2 or not re.fullmatch(r"G-[A-Z0-9]+", sys.argv[1]):
    sys.exit("usage: generate-events.py G-XXXXXXXXXX (the GA4 web stream's measurement ID)")
MEASUREMENT_ID = sys.argv[1]
# A container made from GA4 usually already has a Google tag. Set False if Tags already lists one,
# or page views are counted twice.
INCLUDE_GOOGLE_TAG = True

EVENTS = {
    "cta_click": ["cta_name", "link_text", "link_destination", "cta_area", "page_type"],
    "scroll_depth": ["percent", "page_type"],
    "engaged_time": ["seconds", "page_type"],
}

base = {"accountId": ACCOUNT, "containerId": CONTAINER}


def tpl(key, value):
    return {"type": "TEMPLATE", "key": key, "value": value}


params = sorted({p for ps in EVENTS.values() for p in ps})
variables = [
    {**base, "variableId": str(100 + i), "name": f"DLV - {p}", "type": "v",
     "parameter": [{"type": "INTEGER", "key": "dataLayerVersion", "value": "2"},
                   {"type": "BOOLEAN", "key": "setDefaultValue", "value": "false"},
                   tpl("name", p)]}
    for i, p in enumerate(params)
]
triggers, tags = [], []
for i, (event, ps) in enumerate(EVENTS.items()):
    tid = str(100 + i)
    triggers.append({**base, "triggerId": tid, "name": f"Event - {event}", "type": "CUSTOM_EVENT",
                     "customEventFilter": [{"type": "EQUALS",
                                            "parameter": [tpl("arg0", "{{_event}}"), tpl("arg1", event)]}]})
    tags.append({**base, "tagId": tid, "name": f"GA4 Event - {event}", "type": "gaawe",
                 "parameter": [
                     {"type": "LIST", "key": "eventSettingsTable", "list": [
                         {"type": "MAP", "map": [tpl("parameter", p), tpl("parameterValue", "{{DLV - %s}}" % p)]}
                         for p in ps]},
                     tpl("eventName", event),
                     tpl("measurementIdOverride", MEASUREMENT_ID)],
                 "firingTriggerId": [tid], "tagFiringOption": "ONCE_PER_EVENT",
                 "monitoringMetadata": {"type": "MAP"}, "consentSettings": {"consentStatus": "NOT_SET"}})
if INCLUDE_GOOGLE_TAG:
    tags.insert(0, {**base, "tagId": "99", "name": "Google tag - " + MEASUREMENT_ID, "type": "googtag",
                    "parameter": [tpl("tagId", MEASUREMENT_ID)],
                    "firingTriggerId": ["2147479553"], "tagFiringOption": "ONCE_PER_EVENT",
                    "monitoringMetadata": {"type": "MAP"}, "consentSettings": {"consentStatus": "NOT_SET"}})

print(json.dumps({
    "exportFormatVersion": 2,
    "containerVersion": {
        "container": {"accountId": ACCOUNT, "containerId": CONTAINER, "name": "asha",
                      "publicId": PUBLIC_ID, "usageContext": ["WEB"]},
        "tag": tags, "trigger": triggers, "variable": variables,
        "builtInVariable": [{**base, "type": "EVENT", "name": "Event"}],
    },
}, indent=2))
