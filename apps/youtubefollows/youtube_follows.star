"""
Applet: youtube Subscribers
Summary: youtube Subscribers Count
Description: Display the subscriber count for a provided screen name.
Author: Erick Smith
"""

load("render.star", "render")
load("schema.star", "schema")
load("http.star", "http")
load("encoding/base64.star", "base64")
load("cache.star", "cache")
load("encoding/json.star", "json")
load("humanize.star", "humanize")

youtube_AT = "@"
CACHE_TTL_SECONDS = 60

youtube_ICON = base64.decode("""
iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAAACXBIWXMAAAsTAAALEwEAmpwYAAAc50lEQVR4nO3de7BdV33YcV1dWZJdycIgyw5gW9aQusbCSoaC8QOYFjJ+QsZNNCRDKxogKlAaQUmrtGkySpnpqE1IIlpg1BnSIFKgCkmYqkwT5BcukNj4kTSAbdkQ41dDsaQykWQsWfp1bfY53GtZsu49d5271jn78535/GvvvfY+e/107z3nLFggSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSdK8FwsWLEvOOs6a4/zt5JXHuSp543FuTNYP4O3JxgG8P9lciXcNeA4n8/bnWa8bTrD2V57gGr38BNfyR05wvU8vfR9KUvVNe2i+6CQb5GumPZSvn/bQ3jDt4f6+aRvHB5OtPR9Jtvd8JtnZs/s4X0nuOs5DyTeneTjZd5xDScAMPBXPvX+eiGffY42vx7Pvwzti6j79nzF1D//XmLq3/2NM3fO/FlOvhU0x9Rr5RzH12mleR/3X1OUx9Vq7KKZeg2fH1GtzsvRzQlKm0gt6ee+FfV7vxb629wC4svdQuK73oPjZ3sPjXdMeKv0Hzcd6D59P9R5In+89pL407eF1/7QH23enPfiOVfBABmbv/8XU6/hbMfX67r/mb472OfAH0T4XPh7tc+I3o31u/Go8ezh5W7TPmp+M9tnz+mifRT8W7bNpdfQGkdLPTWneSjf8C5NLey+K5gXy88kvxtS/cD/ce2F9ovdC+1zvhXdr74V4z7QXZ/8Fe7SCBwjAXOyP9nn2V9E+3/482mfebdE+A5tnYfNMbJ6NzTNyW0z9dOSfJ+9Ifjp5Q3JJsqL0814dLNrJ9rXRTsLNhPzHyX3JwQpeZABd8TfR/vrlfyT/Idohofn145ml9wmNQelGmkxelfxC8nvJngpuegBOrvmpaTMY/G7ynmh/NbGw9H6iESjaP6r5Z9H+SGp/BTczAHPzZPL70f5t1JrS+4wqKtrfKW2JdmosfaMCMFzNs775G4PmrbwTpfcgzXPpov9otH+c93AFNyMAZTyY/EqyuvS+pCGWLvDSaD9c5MsV3HQA1KN5q/OtyVuTxaX3K2Uq2k/+an7E/90KbjIA6vbX0f6K4LzS+5cGLNqPAf1kcqSCGwqA0fJ0tB+M9LLS+5lmWLRv+/hs+BAdAObumWjfCv7y0vubTlK6OOdH+ylSNn4Acmv2luYTCy8svd+pV7Qfwftb0f64pvQNAsB4a75UrPkbAR9JXKq0+BPRfsPcdyq4IQDolv8T7R7kswTms2h/z/+VCm4AALrt1vD3AcMvLfKiaL+a0o/7AajF4Wh/LXBa6X1yLIv2I3vvquBCA8CJ3JFcXHq/HJui/V3/+8K/+gGo31PJu0rvnSNfWsQV0b7tovQFBYDZ+MPkrNL76EiWFu7VybcruIgAMIiHkh8rvZ+OVGnBfiba91qWvngAMBfNrwT+Yel9tfqi/X3/lgouGADk0nzbYPMugYWl99kqSwtzevJHFVwoABiGzyRLSu+3VZUW5Kzk9gouDgAM0y3hY4Tb0kK8NPlaBRcFAObDvcm5pfffoqUFOC95sIKLAQDz6YHkJaX34SJFu/k/VMFFAIAS9kTXhoBof+z/zQoWHwBKaoaAF5fel+eldKIvSr5ewaIDQA3+Mnlh6f15qKUTPCP5cgWLDQA1+bNkWel9eiilEzst+UIFiwwANfp8sqj0fp29dFIfq2BxAaBmHy69X2ct2q/zLb2oADAK3lN6385SOpGrk2cqWFAAGAVHkjeU3r/nVLTv9f9uBYsJAKPkOzGqnxEQ7R/9+Yt/ABjMnyanld7PZ1066G0VLB4AjLJ/X3o/n1XpgH8i2u8/Lr1wADDKjiZ/v/S+PqPSgb4geaSCRQOAcfBYclbp/f2UpYP8dAWLBQDj5BOl9/fnLR3gjRUsEgCMo+tL7/MnLB3Y8uTRChYIAMbRt6PG7wtIB/XbFSwOAIyzut4VkA7ox8On/QHAsDWfEri29L7/w9LB3FTBogBAF9xcet//QelA3lzBYgBAl1xTevNflHy9goUAgC75RrKo5ADwzgoWAQC66G2lNv/my36+VcECAEAXPRQlfgoQ/vUPAKVtmO/Nv/ndv3/9A0BZe5LJ+RwA3lLBSQMACxbcOJ8DwFcqOGEAYMGC2+dr8/+7FZwsADDl1fMxAHyyghMFAKYM9+uC0/9gRXKwghMFAKYcSl4wzAHgPRWcJADwXBuHOQDcXcEJAgDP9afD2vwvqeDkAICTu2gYA8CWCk4MADi5Xx7GAPC1Ck4MADi5e3Nv/hdVcFIAwKnl+zVA+o/9ywpOCAA4tQ/kHABuruCEAIBT+5Ncm//fSr5fwQkBAKf2VHJGjgHg+gpOBgCYuatzDAC/UcGJAAAztzXHAOCrfwFgtHxxrpv/kmh/l1D6RACAmWu+HGjxXAaAyys4CQBg9l49lwHgvRWcAAAwe++ZywCwvYITAABm76NzGQD8ASAAjKbbB938J5LvVXACAMDs7U8mBhkAXlLBwQMAgzt3kAHgygoOHAAY3GsGGQDeWsGBAwCD+5lBBoBfruDAAYDB/dIgA8DHKjhwAGBwHxlkAPhsBQcOAAzuvw0yANxawYEDAIO7aZAB4C8qOHAAYHD3DDIAPFLBgQMAg3t4kAHguxUcOAAwuO8MMgD4GGAAGG37BxkAnqrgwAGAwR0aZAA4WsGBAwCDe2aQAaD0QQMAc2QAAIAOMgAAQAcZAACggwwAANBBBgAA6CADAAB0kAEAADrIAAAAHWQAAIAOMgAAQAcZAACggwwAANBBBgAA6CADAORyzTUR27ZFnHlm+WMBOAUDAOTypjfFD3riiYiNGyMWLix/TAAnYQCAXPoDQL+77oq48sryxwVwAgYAyOX4AaDp2LGInTsjzj+//PEBTGMAgFxONAD0O3AgYsuWiKVLyx8nwAIDAOTzfANAv4ceili/vvyxAp1nAIBcZjIA9Lv55oi1a8sfM9BZBgDIZTYDQNORIxHbt0esXFn+2IHOMQBALrMdAPrt3RuxaVPE5GT5cwA6wwAAuQw6APS7996I172u/HkAnWAAgFzmOgD027UrYvXq8ucDjDUDAOSSawBoOnQoYuvWiGXLyp8XMJYMAJBLzgGg36OPRmzYEDExUf78gLFiAIBchjEA9Lvttoh168qfIzA2DACQyzAHgKajRyN27IhYtar8uQIjzwAAuQx7AOi3b1/E5s0RixeXP2dgZBkAIJf5GgD63X9/xLXXlj9vYCQZACCX+R4A+jVvG1yzpvz5AyPFAAC5lBoAmp5+OmLbtojly8uvAzASDACQS8kBoN/jj0ds3BixcGH59QCqZgCAXGoYAPrdeWfE5ZeXXxOgWgYAyKWmAaDp2LH2bYPnnlt+bYDqGAAgl9oGgH4HDkRs2RKxZEn5NQKqYQCAXGodAPrt2ROxfn35dQKqYACAXGofAPrt3h1xySXl1wsoygAAuYzKANB0+HD7tsEVK8qvG1CEAQByGaUBoN+TT0Zs2hQxOVl+/YB5ZQCAXEZxAOh3990RV11Vfg2BeWMAgFxGeQDo13ys8AUXlF9LYOgMAJDLOAwATQcPtm8bXLq0/JoCQ2MAgFzGZQDo98gjERs2lF9XYCgMAJDLuA0A/W65JeLSS8uvL5CVAQByGdcBoOnIkYjt2yPOPrv8OgNZGAAgl3EeAPrt29e+bXDRovLrDcyJAQBy6cIA0O+++yKuvrr8mgMDMwBALl0aAPo1bxu88MLyaw/MmgEAcuniANB06FDE1q0Ry5eXvwbAjBkAIJeuDgD9HnusfdvgxET5awGckgEAcun6ANDvjjsiLrus/PUAnpcBAHIxAEx19GjEjh0R55xT/roAJ2QAgFwMAM9t//6IzZsjFi8uf32AZzEAQC4GgJP3wAMR119f/hoBP2QAgFwMAKdu9+6Iiy8uf62AMABALgaAmXX4cMS2bRFnnln+mkGHGQAgFwPA7HriiYiNGyMWLix/7aCDDACQiwFgsO66K+KKK8pfP+gYAwDkYgAYvGPHInbujDj//PLXETrCAAC5GADm3oEDEVu2RCxdWv56wpgzAEAuBoB8PfhgxPr15a8pjDEDAORiAMjfzTdHrF1b/trCGDIAQC4GgOF05EjE9u0RK1eWv8YwRgwAkIsBYLjt3RuxaVPE5GT5aw1jwAAAuRgA5qd77ol43evKX28YcQYAyMUAML/t2hWxenX56w4jygAAuRgA5r9DhyK2bo1Ytqz89YcRYwCAXAwA5Xr00YgNGyImJsrfBzAiDACQiwGgfLfdFrFuXfl7AUaAAQByMQDU0dGjETt2RKxaVf6egIoZACAXA0Bd7dsXsXlzxOLF5e8NqJABAHIxANTZ/fdHXHtt+fsDKmMAgFwMAHXXvG1wzZry9wlUwgAAuRgA6u/ppyO2bYtYvrz8/QKFGQAgFwPA6PT44xEbN0YsXFj+voFCDACQiwFg9LrzzojLLy9/70ABBgDIxQAwmh071r5t8Nxzy99DMI8MAJCLAWC0O3AgYsuWiCVLyt9LMA8MAJCLAWA82rMnYv368vcTDJkBAHIxAIxXu3dHXHJJ+fsKhsQAALkYAMavw4fbtw2uWFH+/oLMDACQiwFgfHvyyYhNmyImJ8vfZ5CJAQByMQCMf3ffHXHVVeXvNcjAAAC5GAC6UfO2wZ07Iy64oPw9B3NgAIBcDADd6uDB9m2DS5eWv/dgAAYAyMUA0M0eeSRiw4by9x/MkgEAcjEAdLtbbom49NLy9yHMkAEAcjEA6MgRPw1gZBgAIBcDQLdrvmGw2fwnJsrfizADBgDIxQDQzZ5+uv2woOXLy9+DMAsGAMjFANC9du2KWLOm/L0HAzAAQC4GgO50//0R115b/p6DOTAAQC4GgPFv3772I4EXLSp/v8EcGQAgFwPA+Hb0aMSOHRGrVpW/zyATAwDkYgAYz269NWLduvL3F2RmAIBcDADj1aOPelsfY80AALkYAMaj5jP+t26NWLas/D0FQ2QAgFwMAKNf87a+1avL30swDwwAkIsBYHS7556I1762/D0E88gAALkYAEavvXvbt/VNTpa/f2CeGQAgFwPA6NR8ac/27RErV5a/b6AQAwDkYgAYjW66KWLt2vL3CxRmAIBcDAB19+CDEevXl79PoBIGAMjFAFBnBw5EbNkSsXRp+XsEKmIAgFwMAHV17FjEzp0R551X/t6AChkAIBcDQD199asRV1xR/p6AihkAIBcDQPmeeCJi48aIhQvL3w9QOQMA5GIAKNfhwxHbtkWceWb5+wBGhAEAcjEAlGn37oiLLy5//WHEGAAgFwPA/PbAAxHXXVf+usOIMgBALgaA+Wn//ojNmyMWLy5/zWGEGQAgFwPAcDt6NGLHjohVq8pfaxgDBgDIxQAwvO64I+Kyy8pfYxgjBgDIxQCQv8cei9iwIWJiovz1hTFjAIBcDAD5OnQoYuvWiGXLyl9XGFMGAMjFAJCnXbsiLryw/PWEMWcAgFwMAHPrG9+IuPrq8tcROsIAALkYAAZr796ITZsiJifLX0PoEAMA5GIAmF1HjkRs3x6xcmX5awcdZACAXAwAM++WWyJe8Yry1ww6zAAAuRgATt0jj7Rv6yt9rYAwAEAuBoCTd/BgxJYtEUuXlr9OwA8YACAXA8BzO3YsYufOiPPPL399gGcxAEAuBoBnd/fdEVddVf66ACdkAIBcDABtTz7pbX0wAgwAkEvXB4DDhyO2bYtYsaL8tQBOyQAAuXR5ANi9O+KSS8pfA2DGDACQSxcHgD17Im64ofzaA7NmAIBcujQAHDjQvq1vyZLy6w4MxAAAuXRhAGje1rdjR8Q555Rfb2BODACQy7gPAHfeGXH55eXXGcjCAAC5jOsA8Pjj7cf3TkyUX2MgGwMA5DJuA8DTT7dv61u+vPzaAtkZACCXcRoAdu2KWLOm/JoCQ2MAgFzGYQC4//6Ia64pv5bA0BkAIJdRHgD27Ws/vnfRovLrCMwLAwDkMooDwNGj7dv6zj67/PoB88oAALmM2gBw660R69aVXzegCAMA5DIqA8Cjj3pbHxAGAMil9gHg4MH243tPP738WgHFGQAgl5oHgOZtfatXl18joBoGAMilxgHgnnsiXvva8msDVMcAALnUNADs3du+rW9ysvy6AFUyAEAuNQwAR45EbN8e8aIXlV8PoGoGAMil9ABw000Ra9eWXwdgJBgAIJdSA8CDD0asX1/+/IGRYgCAXOZ7ADhwoH1b35Il5c8dGDkGAMhlvgaAY8cidu6MOO+88ucMjCwDAOQyHwPAV78accUV5c8VGHkGAMhlmAPAE09EbNwYsXBh+fMExoIBAHIZxgBw+HDEtm0RZ55Z/vyAsWIAgFxyDwC7d0dcfHH58wLGkgEAcsk1ADzwQMR115U/H2CsGQAgl7kOAPv3R2zeHLF4cflzAcaeAQByGXQAOHo0YseOiFWryp8D0BkGAMhlkAHgjjsiLrus/LEDnWMAgFxmMwA89ljEhg0RExPljxvoJAMA5DKTAeDQoYitWyOWLSt/vECnGQAgl1MNALt2RVx4YfnjBFhgAIB8TjYAfOMbEVdfXf74AKYxAEAuxw8Ae/dGbNoUMTlZ/tgAjmMAgFz6A8CRIxHbt0esXFn+mABOwgAAuTQDwC23RLziFeWPBeAUDACQy+mnlz8GgBkyAABABxkAAKCDDAAA0EEGAADoIAMAAHSQAQAAOsgAAAAdZAAAgA4yAABABxkAAKCDDAAA0EEGAADooEEGgKOlDxoAmJNnBhkAnqrgwAGAwR0aZAD4XgUHDgAMbv8gA8B3KzhwAGBw3xlkAHikggMHAAb38CADwJ9XcOAAwODuHmQAuLmCAwcABveFQQaA36/gwAGAwX1mkAHgYxUcOAAwuI8MMgD86woOHAAY3OZBBoC3VnDgAMDg3jLIAHBlBQcOAAzuNYMMAC+p4MABgMGdO8gAMJHsr+DgAYDZ2zfrzX/aEPDlCk4AAJi92+cyAGyv4AQAgNn76FwGgPdWcAIAwOy9Zy4DwGUVnAAAMHuvmssAcFpyqIKTAABmrtm7Fw88APSGgC9VcCIAwMx9cU6bf28A+PUKTgQAmLmtOQaA6yo4EQBg5q7OMQCckXy/gpMBAE7tqeSMOQ8AvSHgpgpOCAA4tT/Jsvn3BoB/UcEJAQCn9oGcA8CPVnBCAMCpXZRtAOgNAX9RwUkBACd3b9bNvzcA/GoFJwYAnNy/GcYA8PIKTgwAOLmLsw8AvSHgrgpODgB4rjuHsvn3BoB3V3CCAMBzvXuYA8CK5GAFJwkATGk+/OesoQ0AvSFgRwUnCgBM+b2hbv69AeCVFZwoADDlsqEPAL0hwFcEA0AdvjQvm39vAPjpCk4YAFiw4KfmcwCYTB6q4KQBoMuavXhy3gaA3hDw9gpOHAC67OfmdfPvDQDNTwH2VHDyANBFDyeL530A6A0BfgoAAGW8o8jm3xsAmp8CfK2CRQCALrkvOa3YANAbAq6vYCEAoEuuL7r590sH8oUKFgMAuuCW0vv+D0sHsy45UsGiAMA4a/badaX3/WeVDuhDFSwMAIyz3yy93z+ndFBnJN+qYHEAYBw9kawovd+fsHRgb65ggQBgHN1Yep9/3tIBfrKCRQKAcfKp0vv7KUsHuSL5dgWLBQDj4PHkhaX39xmVDvQNybEKFg0ARlmzl15bel+fVemAf6OChQOAUfZbpffzWZcOelHyvypYPAAYRXdEqS/7mWvpwF+a/N8KFhEARsm+ZHXpfXxOpRN4Y/iUQACYqWeSa0rv31lKJ/LOChYUAEbB+0rv21lLJ/SfKlhUAKjZ75Ter7MX7R8Ffr6CxQWAGu1OTiu9Xw+ldGKnJ7dXsMgAUJOvJstL79NDLdpPCry3gsUGgBo8mJxTen+el9KJvjjZU8GiA0BJDycXlN6X57V0wuckX69g8QGghGbzX1N6Py5StEPA1yq4CAAwn5rN/8LS+3DR0gKcm9xTwcUAgPnQ/MP3paX33ypKC7Es+eMKLgoADNOfJStL77tVlRZkcfLpCi4OAAzD55LTS++3VZYWZiLZnByt4EIBQC7bksnS+2z1pUW6IfleBRcMAObi+8k/Lr2vjlRpwdZF++EIpS8eAAyi+Uv/V5XeT0eytHDLk09VcBEBYDb+e/LC0vvoyJcWcWNyqIILCgDP5+nkfclE6b1zbEqLuSb5YgUXFwBO5H8nP156vxzL0sIujPanAQcruNAA0DiSbE0Wl94nx760yH8nubmCiw5At30pubT0vti50qK/KXmkghsAgG7Zm2xKFpbeCztbWvwzk38Xfi0AwPA17+v/UPgL/3pKF+MlyfZofxdT+gYBYLwcS3ZGV7++dxSK9u8DdoRBAIC5az6avtn4/Z5/VIr2bYP/Odr3ZJa+gQAYLc0/Ij+ZXFx6P9OApYu3KtovGPp2BTcUAHXbH+0X91xQev9SptLFPC15S7I7fNsgAFOa3+/fnmxIlpTerzTE0gV+afKvkvsquPEAKOObyZbwh33dLNq/FWjey9l8mMOxCm5IAIan2fSbH/FfFT6vX/3SzXBB8s7k08l3KrhRAZibfckfJO9OXlZ6n9EIlG6UieTS5J8kH0/+MnmmgpsZgBNrforb/Gr3E8l7k1cmk6X3E41B6UZalrwqeVu0X/zwuWgHg/0V3PgAXfE3ydeTzye/nrwjeU2yovQ+oQ4W7XDw8uTvJTcmP5e8P/m1aIeF5ndOzScV/m60HyrRDA/NOxJuS+5K7o32d1N/Fe2PrAwVwKg7HO3z7Mlon2+Nu3qaL3RrnoF/FO0zsXk2Ns/ID0f7zPxg8oFoN/efSt6QXBI2eXWpdMO/IDkrWR3tHy2ui/ZHW69P3pj8ZLI+2rewNF+X/AvRfvbBr/ReSB/qvbA+3nuhfbb3wrtp2ovxwWkv0L1hCIFRdiDa13Cj+QyU/mu7+YdG/zXfvP6b58AfRvtc+C/RPid+O9rnxr+N9jnSbMLNc6X5+6j1PT8R7bPn1dE+iy6K9tn0I9E+q84o/dyUlKn0gl7Ye2E3zu692Nf0Xviv7Lmi91Bo3DDtYdEfTBrv7z1UGh/sPWgaH+09fBqf6T2QdvYeUMcPK333TXuw9f31tAdf3/creCBTv6fiufdO822jx99j98Sz78M7Y+o+7Wt+wte/h38npu7t5sfV/Xv+l2LqtdB/fUzfZP9BTL2eXh9Tr7O1MfX6e3FMvS69f12STlV6WJ4x7cHZ95JpD9a+tdMevH1XTXsw971p2oP7RH522kM+h1+ctnmU8k8HOO6fP8U6ncybT7DmjctPcH1edtw1vPAE13pZ6XtQkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJktTV/j9YXBNHajU5vQAAAABJRU5ErkJggg==
""")

def main(config):
    screen_name = config.get("screen_name", "YouTube")

    if screen_name.startswith(youtube_AT):
        screen_name = screen_name[len(youtube_AT):]

    show_screenname = config.get("show_screenname")=='true'

    cache_key = "youtube_%s" % screen_name
    profile = None #cache.get(cache_key)

    message = "%s%s" % (youtube_AT, screen_name)

    #if profile == None:    
    profile = get_youtube_profile(screen_name)
    print(profile)
    cache.set(cache_key, json.encode(profile), ttl_seconds = 1800)    
    #else:
    #    print(json.decode(profile))
        
    
    profile_img = profile["pfp"]
    subscribers_count = int(profile["subscriberCount"])
    if subscribers_count > 0:
        formatted_subscribers_count = "%s" % humanize.comma(subscribers_count)
    else:
        formatted_subscribers_count = "%s" % humanize.comma(subscribers_count)

    youtube_pic_url = get_cachable_data(profile_img)

    if show_screenname:
        print('Showing')
        screen_name_child = render.Text(
            color = "#3c3c3c",
            content = message,
        )

        if len(message) > 12:
            screen_name_child = render.Marquee(
                width = 64,
                child = screen_name_child,
            )
    else:
        screen_name_child = None

    youtube_pic_url = get_cachable_data(profile_img)

    return render.Root(
        render.Stack(
            children = [
                render.Column(
                    main_align = "center",
                    cross_align = "center",
                    children = [render.Box(
                        height = 32, width = 64, child = render.Image(youtube_pic_url, 64, 64),
                    )]
                ),
                render.Box(height = 32, width = 64, color = "#000000b5"),
                render.Box(
                    render.Row(
                        expanded=True, # Use as much horizontal space as possible
                        main_align="space_evenly", # Controls horizontal alignment
                        cross_align="center", # Controls vertical alignment
                        children = [
                            render.Image(youtube_ICON, 18, 18),
                            render.WrappedText(str(formatted_subscribers_count)),
                        ]
                    )
                )
            ]
        )
    )

def get_cachable_data(url, ttl_seconds = CACHE_TTL_SECONDS):
    key = base64.encode(url)
    print(key)
    data = cache.get(key)
    if data != None:
        return base64.decode(data)

    res = http.get(url = url)
    if res.status_code != 200:
        fail("request to %s failed with status code: %d - %s" % (url, res.status_code, res.body()))

    cache.set(key, base64.encode(res.body()), ttl_seconds = CACHE_TTL_SECONDS)

    return res.body()

def get_youtube_profile(handle):

    # Replace these with your own API keys and secrets
    key = "AIzaSyBAOMK02klPrID1_dIlYxVnnIbyPGzuSek"

    # Set up the request parameters
    size = "bigger"  # or 'original' for the original size
    url = "https://api.socialcounts.org/youtube-live-subscriber-count/search/%s" % (handle)
    print(url)
        
    response = http.get(url)
    
    if response.status_code != 200:
        fail("youtube request failed with status %d", response.status_code)

    body = response.json()

    if body == None or len(body) == 0:
        fail("Check your screen name. (%s)" % handle)

    items = body.get("items", [])
    target_handle = ("@%s" % handle).lower()
    # print(items)
    print("Handle: %s" % target_handle)
    for item in items:
        print("Item: %s" % item.get("handle"))
        item_handle = (item.get("handle") or "").lower()
        if item_handle == target_handle:
            return item

    fail("Handle not found in results: %s" % target_handle)
def get_schema():
    return schema.Schema(
        version = "1",
        fields = [
            schema.Text(
                id = "screen_name",
                name = "Screen Name",
                icon = "user",
                desc = "Screen name for which to display subscriber count",
            ),
            schema.Toggle(
                id = "show_screenname",
                name = "Show screen name",
                icon = "eye-slash",
                desc = "Show the screen name across the bottom.",
                default = True
            )
        ],
    )
