# Venue proposal project format v1

A `.venueproj` file is a UTF-8 JSON object. The studio accepts the signature `"format": "venue-proposal"` and integer `"version": 1`. Files contain proposal data. The renderer and PDF exporter ship with the studio.

| Field | Value |
| --- | --- |
| title | Required Western European text, 1–56 characters |
| company, client, venue | Required Western European text, 1–70 characters each |
| summary | Required Western European text, 1–240 characters |
| arrival, stage, branding | Required Western European text, 1–320 characters each |
| accent | Required hex color in #RRGGBB form |
| rows | Required integer 2, 3 or 4 |
| columns | Integer 2–4. Earlier projects default to 4. |
| seats | Integer 4–8. Earlier projects default to 6. |
| logo | Empty or a PNG data URL. The studio stores logos at up to 512 pixels per side. |
| experience_url | Empty or an absolute HTTPS address, up to 500 characters |

The importer trims and collapses whitespace and retains fields known to v1. It validates before loading a project. Version 1 uses the supplied venue template. A future format that adds assets or new venue templates should define migration and compatibility behavior before release.

The `.venueproj` file is the editable source. The PDF is a standard PDF with an associated HTML supplement. The self-contained HTML carries the browser runtime and proposal data and can run offline. The ZIP is a delivery container for these files.
