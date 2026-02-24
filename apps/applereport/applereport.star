"""
Applet: Apple Sales Report
Summary: Daily Apple App Store sales breakdown
Description: Fetches Apple sales report from Homebridge API and displays units and proceeds for the configured app.
Author: matrix-manager
"""

load("render.star", "render")
load("http.star", "http")
load("encoding/json.star", "json")
load("schema.star", "schema")
load("time.star", "time")
load("humanize.star", "humanize")
load("math.star", "math")

BASE_URL = "http://homebridge:2900/api/salesReports"
COL_SKU = 2
COL_TITLE = 4
COL_UNITS = 7
COL_PROCEEDS = 8

def main(config):
    app_name = config.get("App_Name", "")
    if app_name == "":
        return render.Root(
            child = render.Box(
                child = render.Text("Set App_Name in config", font = "5x8"),
            ),
        )

    # Yesterday's date in YYYY-MM-DD
    now = time.now()
    yesterday = now - time.parse_duration("24h")
    report_date = yesterday.format("2006-01-02")

    url = BASE_URL + "?filter[reportType]=SALES&filter[frequency]=DAILY&filter[reportDate]=" + report_date + "&filter[reportSubType]=SUMMARY&summarize=true&debugColumns=true"

    res = http.get(url)
    if res.status_code != 200:
        return render.Root(
            child = render.Box(
                child = render.Text("API error %d" % res.status_code, font = "5x8"),
            ),
        )

    body = res.json()
    if body == None:
        return render.Root(
            child = render.Box(
                child = render.Text("Invalid JSON response", font = "5x8"),
            ),
        )

    summary = body.get("summary", [])
    total_units = 0
    total_proceeds = 0.0
    display_title = app_name

    for item in summary:
        app_row = item.get("app", "")
        if app_row == "":
            continue

        parts = app_row.split("\t")
        if len(parts) <= max(COL_SKU, COL_UNITS, COL_PROCEEDS):
            continue

        sku = parts[COL_SKU].strip()
        title = parts[COL_TITLE].strip()

        # Match by SKU or Title
        if sku != app_name and title != app_name:
            continue

        if display_title == app_name and title != "":
            display_title = title

        # Units and proceeds from tab-separated row (item.units often 0 in summarized response)
        if len(parts) > COL_UNITS and parts[COL_UNITS] != "":
            total_units = total_units + int(parts[COL_UNITS])
        if len(parts) > COL_PROCEEDS and parts[COL_PROCEEDS] != "":
            total_proceeds = total_proceeds + float(parts[COL_PROCEEDS])

    units_str = humanize.comma(total_units)
    proceeds_rounded = math.round(total_proceeds * 100) / 100
    proceeds_str = "$" + str(proceeds_rounded)


    title_text = render.Text(display_title, font = "5x8")
    if len(display_title) > 12:
        title_text = render.Marquee(width = 64, child = title_text)

    return render.Root(
        child = render.Box(
            width = 64,
            padding = 2,
            child = render.Column(
                main_align = "center",
                cross_align = "start",
                children = [
                    title_text,
                    render.Text("Date: %s" % report_date, font = "5x8"),
                    render.Text("Units: %s" % units_str, font = "5x8"),
                    render.Text("Proceeds: %s" % proceeds_str, font = "5x8"),
                ],
            ),
        ),
    )

def get_schema():
    return schema.Schema(
        version = "1",
        fields = [
            schema.Text(
                id = "App_Name",
                name = "App Name (SKU or Title)",
                icon = "tag",
                desc = "SKU (e.g. EJCL001) or app title to filter sales",
            ),
        ],
    )
