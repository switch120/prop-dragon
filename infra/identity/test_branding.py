from base64 import b64decode
import json
import unittest
import xml.etree.ElementTree as ET

from branding import theme


class Branding(unittest.TestCase):
    def test_visual_settings_only(self):
        spec = theme()
        self.assertEqual(set(spec), {"Assets", "UseCognitoProvidedValues", "Settings"})
        self.assertFalse(spec["UseCognitoProvidedValues"])
        settings = spec["Settings"]
        self.assertEqual(settings["categories"], {"global": {"colorSchemeMode": "DARK"}})
        self.assertTrue(settings["components"]["form"]["logo"]["enabled"])
        self.assertLess(len(json.dumps(spec)), 2 * 1024 * 1024)

    def test_self_contained_assets(self):
        assets = theme()["Assets"]
        self.assertEqual([a["Category"] for a in assets], ["FORM_LOGO", "FAVICON_SVG"])
        for asset in assets:
            self.assertEqual((asset["ColorMode"], asset["Extension"]), ("DARK", "SVG"))
            root = ET.fromstring(b64decode(asset["Bytes"], validate=True))
            for element in root.iter():
                self.assertIn(element.tag.split("}")[-1], ("svg", "g", "path", "text"))
                self.assertFalse(any(k.startswith("on") or "href" in k for k in element.attrib))
            if asset["Category"] == "FORM_LOGO":
                self.assertEqual("".join(root.itertext()).strip(), "Prop Dragon")
                width, height = int(root.attrib["width"]), int(root.attrib["height"])
                self.assertEqual(root.attrib["viewBox"], f"0 0 {width} {height}")
                self.assertTrue(1 <= width / height <= 4)
