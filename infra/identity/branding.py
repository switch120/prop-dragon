"""Render only the visual properties for Cognito managed login. No AWS calls."""
from base64 import b64encode
import json
from pathlib import Path
import xml.etree.ElementTree as ET


def artwork():
    """Use the same mark as the signed app. Keep the wordmark self-contained."""
    mark = (Path(__file__).resolve().parents[2] / "desktop/dragon.svg").read_bytes()
    root = ET.fromstring(mark)
    if root.attrib.get("viewBox") != "0 0 48 48":
        raise ValueError("Check desktop logo dimensions")
    paths = []
    for path in root:
        if path.tag != "{http://www.w3.org/2000/svg}path" or set(path.attrib) != {"fill", "d"}:
            raise ValueError("Expected a path-only desktop logo")
        paths.append(ET.tostring(ET.Element("path", path.attrib), encoding="unicode"))
    # Cognito accepts form logos with a width-to-height ratio of 1:1 to 4:1.
    logo = ('<svg xmlns="http://www.w3.org/2000/svg" width="252" height="66" viewBox="0 0 252 66">'
            '<g transform="translate(0 9)">' + "".join(paths) + '</g>'
            '<text x="58" y="43" fill="#f5f1e9" font-family="Arial,sans-serif" '
            'font-size="29" font-weight="bold">Prop Dragon</text></svg>').encode()
    return [dict(Category=kind, ColorMode="DARK", Extension="SVG", Bytes=b64encode(data).decode())
            for kind, data in [("FORM_LOGO", logo), ("FAVICON_SVG", mark)]]


def theme():
    def button(bg):
        return dict(backgroundColor=bg, textColor="221b16ff")

    # The service merges omitted attributes with its defaults. Leave provider
    # ordering, challenge timers, forms, legal copy and translations untouched.
    settings = {
        "categories": {"global": {"colorSchemeMode": "DARK"}},
        "components": {
            "form": {"logo": {"enabled": True, "location": "CENTER", "position": "TOP", "formInclusion": "IN"},
                     "borderRadius": 16, "darkMode": {"backgroundColor": "191c20ff", "borderColor": "424650ff"}},
            "favicon": {"enabledTypes": ["SVG"]},
            "pageBackground": {"image": {"enabled": False}, "darkMode": {"color": "111417ff"}},
            "pageText": {"darkMode": {"bodyColor": "e2e3e5ff", "headingColor": "f5f1e9ff",
                                       "descriptionColor": "c8c9cdff"}},
            "primaryButton": {"darkMode": {"defaults": button("ffaf78ff"), "hover": button("ffc393ff"),
                                            "active": button("f3a16aff")}},
            "secondaryButton": {"darkMode": {"defaults": {"backgroundColor": "191c20ff",
                                                           "borderColor": "ffaf78ff", "textColor": "ffb98aff"}}},
        },
        "componentClasses": {
            "buttons": {"borderRadius": 10},
            "input": {"borderRadius": 9, "darkMode": {"defaults": {"backgroundColor": "25292dff",
                                                                     "borderColor": "828785ff"}}},
            "inputLabel": {"darkMode": {"textColor": "f5f1e9ff"}},
            "link": {"darkMode": {"defaults": {"textColor": "ffb98aff"}, "hover": {"textColor": "ffd4b7ff"}}},
            "focusState": {"darkMode": {"borderColor": "ffaf78ff"}},
        },
    }
    return dict(UseCognitoProvidedValues=False, Settings=settings, Assets=artwork())


if __name__ == "__main__":
    print(json.dumps(theme()))
