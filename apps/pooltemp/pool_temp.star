"""
Applet: Indego Stations
Summary: Indego station availability
Description: The user selects an Indego (Philadelphia bike share) station and Tidbyt will regularly display the number of regular and electric bikes available.
Author: RayPatt
"""

load("render.star", "render")
load("http.star", "http")
load("encoding/base64.star", "base64")
load("schema.star", "schema")
load("math.star", "math")

#url = "http://shellyuni-c45bbe6accd4.smith288.redirectme.net/status"
#url = "http://shellyuni-c45bbe6accd4.local/status"
url_spa = "http://homebridge:8086/query?pretty=true&db=nodered&q=SELECT+last%28%22ext_temperature_f_0%22%29+as+%22Spa%22%2c+last%28%22ext_temperature_f_1%22%29+as+%22Air%22%2c+last%28%22volts_0%22%29+as+volts++FROM+%22pool_temp%22+"
#url_lanai = "http://homebridge:8086/query?pretty=true&db=nodered&q=SELECT+last%28%22sensor_humidity%22%29+as+%22humidity%22%2c+last%28%22sensor_temperature%22%29+as+%22Air%22++FROM+%22lanai_temp%22+"
url_lanai = "http://homebridge:8086/query?pretty=true&db=weatherstation&q=SELECT%20last(%22humidity%22),%20last(%22tempf%22),%20last(%22windspeedmph%22)%20FROM%20%22weather%22"
url_raincheck = "http://shelly1minig3-84fce6373d68/rpc/Shelly.GetStatus"

DEFAULT_FONT = "tb-8"

def calculate_feels_like(tempf, humidity, windspeedmph):
    # Convert everything to float for safety
    T = float(tempf)
    H = float(humidity)
    W = float(windspeedmph)

    # Heat Index (used when hot)
    heat_index = -42.379 + 2.04901523 * T + 10.14333127 * H \
        - 0.22475541 * T * H \
        - 0.00683783 * T * T \
        - 0.05481717 * H * H \
        + 0.00122874 * T * T * H \
        + 0.00085282 * T * H * H \
        - 0.00000199 * T * T * H * H

    # Wind Chill (used when cold)
    if T <= 50 and W > 3.0:
        wind_chill = 35.74 + 0.6215 * T - 35.75 * math.pow(W, 0.16) + 0.4275 * T * math.pow(W, 0.16)
    else:
        wind_chill = T

    # Choose which to show
    if T >= 80:
        return int(heat_index)
    else:
        return int(wind_chill)


def main(config):
    rep = http.get(url_spa)
    if rep.status_code != 200:
        fail("Request failed with status %d", rep.status_code)

    #all = rep.json()["features"]

    name = "Outdoor"

    spaColor = "#fff"
    ambientColor = "#0089bf"
    humidityColor = "#fff"
    rainColor = "#0000FF"

    print(rep.json()["results"][0]["series"][0]["values"][0][2])
    ambientTemp = int(rep.json()["results"][0]["series"][0]["values"][0][2])
    spaTemp = int(rep.json()["results"][0]["series"][0]["values"][0][1])
    uni_battery_volts = float(rep.json()["results"][0]["series"][0]["values"][0][3])

    rep = http.get(url_lanai)
    if rep.status_code != 200:
        fail("Request failed with status %d", rep.status_code)

    humidity = float(rep.json()["results"][0]["series"][0]["values"][0][1])
    lanaiTemp = int(rep.json()["results"][0]["series"][0]["values"][0][2])
    lanaiWindSpeed = float(rep.json()["results"][0]["series"][0]["values"][0][3])
    lanaiFeelsLike = calculate_feels_like(lanaiTemp, humidity, lanaiWindSpeed)
    
    rep = http.get(url_raincheck)
    if rep.status_code != 200:
        rainColor = "#000"
    else:
        print(repr(rep.json()["switch:0"]["output"]))
        if rep.json()["switch:0"]["output"] == False:
            rainColor = "#000"   

    FULL_CHARGE_VOLTAGE = 14.6
    EMPTY_CHARGE_VOLTAGE = 10.0
    chargePercent = (uni_battery_volts - EMPTY_CHARGE_VOLTAGE) / (FULL_CHARGE_VOLTAGE - EMPTY_CHARGE_VOLTAGE) * 100
    uni_battery_charge = math.round(chargePercent * 10) / 10

    ambientTemp = lanaiTemp
    
    ambient = str(ambientTemp)+"º"
    spa = str(spaTemp)+"º"
    
    if spaTemp > 90:
        spaColor = "#FFFF00"
    if spaTemp > 95:
        spaColor = "#FF0000"
    if humidity > 60:
        humidityColor = "#FFFF00"
    if humidity > 80:
        humidityColor = "#FF0000"


    ambientColor = "#0089bf"
    if ambientTemp > 80:
        ambientColor = "#FFFF00"    
    if ambientTemp > 85:
        ambientColor = "#FF0000"

    if uni_battery_charge > 80:
        battery_color = "#00A222"
    if uni_battery_charge < 80 and uni_battery_charge > 60:
        battery_color = "#FCF800"
    if uni_battery_charge < 60 and uni_battery_charge > 40:
        battery_color = "#000FFC"
    if uni_battery_charge < 40:
        battery_color = "#FF0000"
    
    print(str(uni_battery_charge) + " " + str(spaTemp) + " " + str(ambientTemp) + " " + str(humidity))
    # Variable that gives me a percentage from uni_battery_charge from a total of 32
    column_battery = int((uni_battery_charge / 100) * 64)
    print("Battery: %s" % uni_battery_charge)
    if uni_battery_charge > 50:
        battery_color = "#000"

    return render.Root(
        child = render.Column(
            children = [

                render.Column(
                    children=[
                        render.Box(width=64, height=1, color=rainColor),
                        render.Box(width=1, height=2, color="#000"),
                    ],
                ),

                render.Box(
                    width = 64,
                    height = 9,
                    color = "#000",
                    padding = 0,
                    child =
                        render.Row(
                            expanded = True,
                            main_align="start",
                            cross_align="center",
                            children = [
                                render.Box(width=1, height=9, color="#000"),  # Left spacer
                                render.Text("Spa: %s" % spa, color=spaColor, font=DEFAULT_FONT),
                            ],
                        ),
                ),

                render.Box(
                    width = 64,
                    height = 9,
                    color = "#000",
                    padding = 0,
                    child =
                        render.Row(
                            expanded = True,
                            main_align="start",
                            cross_align="center",
                            children = [
                                render.Box(width=1, height=9, color="#000"),  # Left spacer
                                render.Text("Air: %s (%s)" % (ambient, lanaiFeelsLike), color=ambientColor, font=DEFAULT_FONT),
                            ],
                        ),
                ),

                render.Box(
                    width = 64,
                    height = 9,
                    color = "#000",
                    padding = 0,
                    child =
                        render.Row(
                            expanded = True,
                            main_align="start",
                            cross_align="center",
                            children = [
                                render.Box(width=1, height=9, color="#000"),  # Left spacer
                                render.Text("Hum: %s%%" % humidity, color=humidityColor, font=DEFAULT_FONT),
                            ],
                        ),
                ),
            ],
        )
    )
