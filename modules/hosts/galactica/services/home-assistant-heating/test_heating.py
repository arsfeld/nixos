import unittest
from types import SimpleNamespace

from harness import MONDAY, SATURDAY, Hass, at, automation, render_entity, render_variables

LIVING = "sensor.heating_living_area_target"
OFFICE = "sensor.heating_office_target"


class LivingAreaTemperature(unittest.TestCase):
    def render(self, ir, lr, dr):
        hass = Hass(at(MONDAY, "12:00"), {
            "sensor.living_room_ir_temperature_2": ir,
            "sensor.living_room_1_temperature": lr,
            "sensor.dining_room_temperature": dr,
        })
        return render_entity(hass, "sensor", "living_area_temperature").value

    def test_median_of_the_three(self):
        self.assertEqual(self.render("21.5", "20.0", "19.5"), 20.0)

    def test_ignores_an_unavailable_sensor(self):
        self.assertEqual(self.render("unavailable", "20.0", "19.0"), 19.5)


def target(zone, now, states=None, this=None):
    return render_entity(Hass(now, states), "sensor", f"heating_{zone}_target", this)


def office(now, temp="18.0", rate="0", extra=None, this=None):
    return target("office", now, {
        "sensor.office_temperature": temp,
        "input_number.heating_rate_office": rate,
        **(extra or {}),
    }, this)


class OfficeTarget(unittest.TestCase):
    def test_base_before_preheat_shows_start(self):
        r = office(at(MONDAY, "06:00"))
        # (20 - 18) / 1.5 °C/h seed = 80 min before 08:30
        self.assertEqual((r.value, r.attributes["reason"], r.attributes["start"]), (16, "base", "07:10"))

    def test_preheats_from_the_seed_rate(self):
        r = office(at(MONDAY, "07:30"))
        self.assertEqual(
            (r.value, r.attributes["reason"], r.attributes["minutes"], r.attributes["from_temp"]),
            (20, "preheat", 60, 18.0),
        )

    def test_learned_rate_shortens_the_lead(self):
        r = office(at(MONDAY, "07:30"), rate="3")
        self.assertEqual((r.value, r.attributes["start"]), (16, "07:50"))

    def test_preheat_latches_once_the_room_is_warm(self):
        first = office(at(MONDAY, "07:30"))
        r = office(at(MONDAY, "08:00"), temp="20.0", this=first)
        self.assertEqual(
            (r.value, r.attributes["reason"], r.attributes["from_temp"], r.attributes["reached"]),
            (20, "preheat", 18.0, True),
        )

    def test_a_warm_room_without_latch_waits(self):
        self.assertEqual(office(at(MONDAY, "08:00"), temp="20.0").attributes["reason"], "base")

    def test_one_window_day_and_evening(self):
        for hhmm, want in {"09:00": 20, "12:30": 20, "18:00": 20, "21:00": 20, "23:59": 20, "02:00": 16}.items():
            with self.subTest(hhmm):
                self.assertEqual(office(at(MONDAY, hhmm), temp="21.0").value, want)

    def test_cold_office_preheats_up_to_3_5_hours(self):
        # (20 - 16) / 1.5 °C/h = 160 min before 08:30
        self.assertEqual(office(at(MONDAY, "05:00"), temp="16.0").attributes["start"], "05:50")
        # (20 - 13) / 1.5 °C/h = 280 min, capped at 210 before 08:30
        self.assertEqual(office(at(MONDAY, "04:00"), temp="13.0").attributes["start"], "05:00")

    def test_weekend_window_is_08_to_22(self):
        for hhmm, want in {"07:59": 16, "08:00": 20, "21:59": 20, "22:00": 16}.items():
            with self.subTest(hhmm):
                self.assertEqual(office(at(SATURDAY, hhmm), temp="21.0").value, want)
        self.assertEqual(office(at(SATURDAY, "07:00"), temp="16.0").attributes["reason"], "preheat")

    def test_boost(self):
        r = office(at(MONDAY, "10:00"), extra={"input_boolean.heating_boost_office": "on"})
        self.assertEqual((r.value, r.attributes["reason"]), (21, "boost"))

    def test_mild_weather_does_not_lower_it(self):
        # 2026-11-22: the outdoor cap is gone; the office is 20 whatever the weather.
        self.assertEqual(office(at(MONDAY, "10:00"), temp="20.0", extra={"sensor.outdoor_weather_hilo": "15"}).value, 20)


def living(now, temp="19.0", rate="0", extra=None, this=None):
    return target("living_area", now, {
        "sensor.living_area_temperature": temp,
        "input_number.heating_rate_living_area": rate,
        **(extra or {}),
    }, this)


class LivingAreaTarget(unittest.TestCase):
    def test_morning_preheat_from_the_seed_rate(self):
        # (20 - 19) / 0.4 °C/h = 150 min before 07:00
        r = living(at(MONDAY, "04:00"))
        self.assertEqual((r.value, r.attributes["start"]), (18, "04:30"))
        self.assertEqual(living(at(MONDAY, "04:40")).attributes["reason"], "preheat")

    def test_learned_rate(self):
        self.assertEqual(living(at(MONDAY, "04:00"), rate="1").attributes["start"], "06:00")

    def test_weekday_windows(self):
        for hhmm, want in {"07:30": 20, "12:00": 19, "17:30": 20, "21:00": 18}.items():
            with self.subTest(hhmm):
                self.assertEqual(living(at(MONDAY, hhmm), temp="20.0").value, want)

    def test_afternoon_preheat_start(self):
        r = living(at(MONDAY, "12:00"))
        self.assertEqual((r.value, r.attributes["reason"], r.attributes["start"]), (19, "schedule", "14:30"))

    def test_weekend_all_day(self):
        self.assertEqual(living(at(SATURDAY, "12:00"), temp="20.0").value, 20)

    def test_boost(self):
        r = living(at(MONDAY, "21:00"), extra={"input_boolean.heating_boost_living_area": "on"})
        self.assertEqual((r.value, r.attributes["reason"]), (21, "boost"))


class OtherZones(unittest.TestCase):
    def test_bedrooms_and_bathroom(self):
        self.assertEqual(target("bedrooms", at(MONDAY, "12:00")).value, 18)
        self.assertEqual(target("bathroom", at(MONDAY, "12:00")).value, 19)
        boost = {"input_boolean.heating_boost_bedrooms": "on"}
        self.assertEqual(target("bedrooms", at(MONDAY, "12:00"), boost).value, 20)
        self.assertEqual(target("bathroom", at(MONDAY, "12:00"), boost).value, 20)

    def test_downstairs_bathroom_follows_the_office(self):
        states = {"sensor.bathroom_downstairs_temperature": "19.0", "input_number.heating_rate_office": "0"}
        self.assertEqual(target("bathroom_downstairs", at(MONDAY, "09:00"), states).value, 18)
        self.assertEqual(target("bathroom_downstairs", at(MONDAY, "03:00"), states).value, 14)
        self.assertEqual(target("bathroom_downstairs", at(SATURDAY, "09:00"), states).value, 18)
        self.assertEqual(target("bathroom_downstairs", at(SATURDAY, "23:00"), states).value, 14)
        boost = {**states, "input_boolean.heating_boost_office": "on"}
        self.assertEqual(target("bathroom_downstairs", at(MONDAY, "09:00"), boost).value, 19)

    def test_downstairs_bathroom_stays_below_the_office(self):
        # 2026-11-26: its door to the office is open, so it must stay 2 below
        # the office or its baseboard heats the office and never stops. Rooms
        # at the same temperature, so pre-heat leads are comparable.
        for day in (MONDAY, SATURDAY):
            for boost in ("off", "on"):
                states = {
                    "sensor.office_temperature": "17.0",
                    "sensor.bathroom_downstairs_temperature": "17.0",
                    "input_number.heating_rate_office": "0",
                    "input_boolean.heating_boost_office": boost,
                }
                for minute in range(0, 24 * 60, 30):
                    now = at(day, "%02d:%02d" % divmod(minute, 60))
                    with self.subTest(day=day, boost=boost, minute=minute):
                        gap = target("office", now, states).value - target("bathroom_downstairs", now, states).value
                        # Wider only while the office pre-heats ahead of it.
                        self.assertGreaterEqual(gap, 2)

    def test_family_room(self):
        states = {"sensor.living_room_2_temperature": "18.0", "input_number.heating_rate_family_room": "0"}
        # (20 - 18) / 1.0 °C/h seed = 2 h before 17:00
        r = target("family_room", at(MONDAY, "16:30"), states)
        self.assertEqual((r.value, r.attributes["reason"]), (20, "preheat"))
        self.assertEqual(target("family_room", at(MONDAY, "12:00"), {**states, "sensor.living_room_2_temperature": "20.0"}).value, 16)
        self.assertEqual(target("family_room", at(SATURDAY, "09:00"), states).value, 20)

    def test_family_room_preheats_up_to_4_hours(self):
        states = {"sensor.living_room_2_temperature": "16.0", "input_number.heating_rate_family_room": "0"}
        # (20 - 16) / 1.0 °C/h = 240 min before 17:00, exactly the cap
        self.assertEqual(target("family_room", at(MONDAY, "12:00"), states).attributes["start"], "13:00")
        cold = {**states, "sensor.living_room_2_temperature": "15.0"}
        self.assertEqual(target("family_room", at(MONDAY, "12:00"), cold).attributes["start"], "13:00")

    def test_garage_holds_15_at_all_times(self):
        for now in (at(MONDAY, "03:00"), at(MONDAY, "12:00"), at(SATURDAY, "21:00")):
            with self.subTest(now):
                self.assertEqual(target("garage", now).value, 15)


def living_binary(unique_id, temp, target, reason, minutes=None, this="off", extra=None):
    hass = Hass(at(MONDAY, "06:30"), {
        "sensor.living_area_temperature": temp,
        LIVING: (target, {"reason": reason, "minutes": minutes}),
        "input_number.heating_rate_living_area": "0",
        **(extra or {}),
    })
    return render_entity(hass, "binary_sensor", unique_id, SimpleNamespace(state=this, attributes={})).value


class Shortfall(unittest.TestCase):
    def test_cases(self):
        cases = [
            # temp, target, reason, minutes, this, want
            ("19.5", "20", "preheat", 30, "off", True),   # 19.5 + 0.4 * 0.5 = 19.7 < 20
            ("19.5", "20", "preheat", 60, "off", False),  # more than 45 min to go
            ("19.9", "20", "preheat", 30, "off", False),  # projected 20.1
            ("19.8", "20", "schedule", None, "on", True),  # keeps going into the window
            ("18.8", "19", "schedule", None, "on", False),  # not a comfort window
            ("20.5", "21", "boost", None, "off", True),
            ("20.0", "20", "preheat", 10, "on", False),  # reached
        ]
        for temp, tgt, reason, minutes, this, want in cases:
            with self.subTest((temp, tgt, reason, minutes, this)):
                self.assertEqual(living_binary("living_area_shortfall", temp, tgt, reason, minutes, this), want)


class Backup(unittest.TestCase):
    def test_cases(self):
        cases = [
            ("16.5", "base", "off", True),      # night floor 17
            ("17.5", "schedule", "off", True),  # day floor 18
            ("18.2", "schedule", "off", False),
            ("18.5", "schedule", "on", True),   # holds until floor + 1
        ]
        for temp, reason, this, want in cases:
            with self.subTest((temp, reason, this)):
                self.assertEqual(living_binary("living_area_needs_backup", temp, "19", reason, None, this), want)


class LivingBaseboardsTarget(unittest.TestCase):
    def render(self, shortfall, backup, reason):
        hass = Hass(at(MONDAY, "06:30"), {
            LIVING: ("20", {"reason": reason}),
            "binary_sensor.living_area_shortfall": shortfall,
            "binary_sensor.living_area_needs_backup": backup,
        })
        return render_entity(hass, "sensor", "heating_living_baseboards_target").value

    def test_cases(self):
        self.assertEqual(self.render("on", "off", "preheat"), 20)
        self.assertEqual(self.render("off", "on", "base"), 18)
        self.assertEqual(self.render("off", "on", "schedule"), 19)
        self.assertEqual(self.render("off", "off", "schedule"), 5)


def heat_pump(temp, target, current="off", outdoor="8", defi="off", trigger_id="1"):
    hass = Hass(at(MONDAY, "06:30"), {
        "sensor.living_area_temperature": temp,
        LIVING: target,
        "climate.living_room_heat_pump": current,
        "sensor.outdoor_weather_hilo": outdoor,
        "sensor.defi_hilo": defi,
    })
    return render_variables(hass, "Heating - Heat pump", {"id": trigger_id})


class HeatPump(unittest.TestCase):
    def test_comfort_runs_at_21(self):
        v = heat_pump("19.2", "20")
        self.assertEqual((v["want"], v["setpoint"]), ("heat", 21))

    def test_eco_mild_weather_still_21(self):
        v = heat_pump("18.8", "19")
        self.assertEqual((v["want"], v["setpoint"]), ("heat", 21))

    def test_eco_cold_weather_setpoint_21(self):
        self.assertEqual(heat_pump("18.8", "19", outdoor="2")["setpoint"], 21)

    def test_stays_on_however_warm(self):
        self.assertEqual(heat_pump("23.0", "20", current="heat")["want"], "heat")
        self.assertEqual(heat_pump("23.0", "18")["want"], "heat")

    def test_off_during_hilo_reduction(self):
        self.assertEqual(heat_pump("19.0", "20", defi="reduction")["want"], "off")

    def test_on_when_temperature_unknown(self):
        self.assertEqual(heat_pump("unavailable", "20")["want"], "heat")

    def test_resends_on_start(self):
        self.assertTrue(heat_pump("19.0", "20", trigger_id="start")["resend"])

    def test_resends_when_the_ir_hub_returns(self):
        self.assertTrue(heat_pump("19.0", "20", trigger_id="ir_back")["resend"])
        self.assertFalse(heat_pump("19.0", "20")["resend"])
        back = [t for t in automation("Heating - Heat pump")["triggers"] if t.get("id") == "ir_back"]
        self.assertEqual([(t["entity_id"], t["from"]) for t in back], [("remote.living_room_ir", "unavailable")])

    def test_state_trigger_ignores_attribute_only_changes(self):
        # Without a from/to filter HA fires on every attribute tick of the
        # living target (pre-heat minutes); any not_to makes it state-only.
        state = [t for t in automation("Heating - Heat pump")["triggers"] if t["trigger"] == "state"]
        self.assertEqual([t.get("not_to") for t in state], [["unknown", "unavailable"]] * 2)


AWAY = {"input_boolean.heating_away": "on"}


class Away(unittest.TestCase):
    def test_every_zone_holds_its_away_target_all_week(self):
        want = {"living_area": 15, "bedrooms": 15, "bathroom": 15, "office": 15,
                "bathroom_downstairs": 13, "family_room": 15, "garage": 15}
        boosts = {f"input_boolean.heating_boost_{h}": "on" for h in ("living_area", "bedrooms", "office")}
        for zone, value in want.items():
            for day in (MONDAY, SATURDAY):
                for hour in range(24):
                    for extra in ({}, boosts):
                        with self.subTest(zone=zone, day=day, hour=hour, boosted=bool(extra)):
                            r = target(zone, at(day, f"{hour:02d}:00"), {**AWAY, **extra})
                            self.assertEqual((r.value, r.attributes["reason"]), (value, "away"))

    def test_ends_a_running_preheat(self):
        running = office(at(MONDAY, "07:30"))
        self.assertEqual(running.attributes["reason"], "preheat")
        r = office(at(MONDAY, "07:31"), extra=AWAY, this=running)
        self.assertEqual((r.value, r.attributes["reason"], r.attributes["since"]), (15, "away", None))

    def test_turning_it_off_resumes_the_schedule(self):
        away = office(at(MONDAY, "09:59"), extra=AWAY)
        r = office(at(MONDAY, "10:00"), extra={"input_boolean.heating_away": "off"}, this=away)
        self.assertEqual((r.value, r.attributes["reason"]), (20, "schedule"))

    def test_heat_pump_is_lowered_but_stays_above_the_baseboards(self):
        hass = Hass(at(MONDAY, "18:00"), {**AWAY, "sensor.defi_hilo": "off", "climate.living_room_heat_pump": "heat"})
        v = render_variables(hass, "Heating - Heat pump", {"id": "1"})
        self.assertEqual((v["want"], v["setpoint"]), ("heat", 18))

    def test_living_baseboards_back_it_up_at_the_away_target(self):
        for backup in ("on", "off"):
            hass = Hass(at(MONDAY, "18:00"), {
                **AWAY, LIVING: ("15", {"reason": "away"}),
                "binary_sensor.living_area_shortfall": "off",
                "binary_sensor.living_area_needs_backup": backup,
            })
            self.assertEqual(render_entity(hass, "sensor", "heating_living_baseboards_target").value, 15)

    def test_no_shortfall_while_away(self):
        self.assertEqual(living_binary("living_area_shortfall", "14.0", "15", "away", this="on", extra=AWAY), False)

    def test_nothing_turns_it_off(self):
        from harness import CONFIG
        for a in CONFIG["automation"]:
            self.assertNotIn("heating_away", str(a["actions"]))


class WaterHeater(unittest.TestCase):
    ALIAS = "Heating - Water heater"

    def want(self, away):
        hass = Hass(at(MONDAY, "12:00"), {"input_boolean.heating_away": away})
        return render_variables(hass, self.ALIAS, {})["want"]

    def sends(self, heater, want, index=1, trigger_id="0"):
        loop = automation(self.ALIAS)["actions"][0]["repeat"]
        hass = Hass(at(MONDAY, "12:00"), {"switch.water_heater": heater})
        return hass.render(loop["while"][0]["value_template"], repeat=SimpleNamespace(index=index), want=want, trigger={"id": trigger_id})

    def test_off_only_while_away(self):
        self.assertEqual([self.want(s) for s in ("on", "off", "unknown")], ["off", "on", "on"])

    def test_sends_until_it_takes_at_most_5_times(self):
        self.assertTrue(self.sends("on", "off"))
        self.assertTrue(self.sends("off", "on", index=5))
        self.assertFalse(self.sends("off", "on", index=6))
        self.assertFalse(self.sends("off", "off"))
        self.assertFalse(self.sends("unavailable", "on"))

    def test_away_change_sends_whatever_the_heater_reports(self):
        self.assertTrue(self.sends("off", "off", trigger_id="away"))
        self.assertFalse(self.sends("off", "off", index=2, trigger_id="away"))
        self.assertFalse(self.sends("unavailable", "off", trigger_id="away"))
        away = [t for t in automation(self.ALIAS)["triggers"] if t.get("id") == "away"]
        self.assertEqual([t["entity_id"] for t in away], ["input_boolean.heating_away"])

    def test_action_follows_want(self):
        step = automation(self.ALIAS)["actions"][0]["repeat"]["sequence"][0]
        self.assertEqual(step["target"], {"entity_id": "switch.water_heater"})
        hass = Hass(at(MONDAY, "12:00"))
        self.assertEqual([hass.render(step["action"], want=w) for w in ("on", "off")], ["switch.turn_on", "switch.turn_off"])

    def test_reasserted_when_it_could_have_been_missed(self):
        got = {(t["trigger"], t.get("entity_id", t.get("at", t.get("event")))) for t in automation(self.ALIAS)["triggers"]}
        self.assertEqual(got, {
            ("homeassistant", "start"), ("time", "06:00:00"), ("state", "input_boolean.heating_away"),
            ("state", "switch.water_heater"), ("state", "sensor.defi_hilo"),
        })

    def test_stands_down_for_hilo(self):
        condition = automation(self.ALIAS)["conditions"][0]["value_template"]
        self.assertFalse(Hass(at(MONDAY, "12:00"), {"sensor.defi_hilo": "reduction"}).render(condition))
        self.assertTrue(Hass(at(MONDAY, "12:00"), {"sensor.defi_hilo": "off"}).render(condition))


class IrHubAlert(unittest.TestCase):
    def test_lost_after_15_minutes_and_back(self):
        triggers = {t["id"]: t for t in automation("Heating - IR hub alert")["triggers"]}
        self.assertEqual((triggers["lost"]["to"], triggers["lost"]["for"]), ("unavailable", {"minutes": 15}))
        self.assertEqual(triggers["back"]["from"], "unavailable")


ALL_BASEBOARDS = {
    "climate.master_bedroom", "climate.amanda_bedroom", "climate.beas_bedroom", "climate.bathroom",
    "climate.office", "climate.bathroom_downstairs", "climate.living_room_2", "climate.living_room_1",
    "climate.dining_room", "climate.workshop_1", "climate.workshop_2", "climate.garage",
}


class Baseboards(unittest.TestCase):
    ALIAS = "Heating - Baseboards"

    def test_target_change_sets_only_that_zone(self):
        hass = Hass(at(MONDAY, "06:30"), {OFFICE: "21"})
        trigger = {"id": "change", "entity_id": OFFICE}
        self.assertEqual(render_variables(hass, self.ALIAS, trigger)["pairs"], [["climate.office", "21"]])

    def test_first_target_after_restart_counts_as_a_change(self):
        change = [t for t in automation(self.ALIAS)["triggers"] if t["id"] == "change"]
        self.assertEqual([t.get("not_from") for t in change], [None])
        condition = automation(self.ALIAS)["conditions"][1]["value_template"]
        restart = {"id": "change", "from_state": SimpleNamespace(state="unknown"), "to_state": SimpleNamespace(state="21")}
        self.assertTrue(Hass(at(SATURDAY, "08:44")).render(condition, trigger=restart))

    def test_a_baseboard_back_from_unavailable_gets_its_target(self):
        # 2026-12-08: the family room's pre-heat target went 16 -> 20 while
        # climate.living_room_2 was briefly unavailable; the command was
        # skipped and the room stayed on 16 until the next change.
        back = [t for t in automation(self.ALIAS)["triggers"] if t["id"] == "back"]
        self.assertEqual(len(back), 1)
        self.assertEqual(set(back[0]["entity_id"]), ALL_BASEBOARDS)
        self.assertEqual(back[0]["from"], ["unavailable", "unknown"])
        self.assertEqual(back[0]["not_to"], ["unavailable", "unknown"])
        hass = Hass(at(MONDAY, "15:50"), {"sensor.heating_family_room_target": "20"})
        trigger = {"id": "back", "entity_id": "climate.living_room_2"}
        self.assertEqual(render_variables(hass, self.ALIAS, trigger)["pairs"], [["climate.living_room_2", "20"]])
        condition = automation(self.ALIAS)["conditions"][1]["value_template"]
        returned = {"id": "back", "from_state": SimpleNamespace(state="unavailable"), "to_state": SimpleNamespace(state="heat")}
        self.assertTrue(hass.render(condition, trigger=returned))

    def test_start_morning_and_challenge_end_reassert_everything(self):
        others = [t for t in automation(self.ALIAS)["triggers"] if t["id"] not in ("change", "back")]
        self.assertEqual({t["id"] for t in others}, {"all"})
        self.assertEqual(
            sorted((t["trigger"], t.get("at", t.get("event", "")), t.get("entity_id", ""), t.get("to", "")) for t in others),
            [("homeassistant", "start", "", ""), ("state", "", "sensor.defi_hilo", "off"), ("time", "06:00:00", "", "")],
        )

    def test_all_sets_every_baseboard_once(self):
        # Both the 06:00 trigger and a challenge ending (defi -> off) carry id "all".
        hass = Hass(at(MONDAY, "06:00"), {"sensor.defi_hilo": "off"})
        trigger = {"id": "all", "entity_id": "sensor.defi_hilo"}
        pairs = render_variables(hass, self.ALIAS, trigger)["pairs"]
        devices = [d for d, _ in pairs]
        self.assertEqual(len(devices), len(set(devices)))
        self.assertEqual(set(devices), ALL_BASEBOARDS)

    def sends(self, trigger_id, wanted, reported, state="heat"):
        step = automation(self.ALIAS)["actions"][0]["repeat"]["sequence"][0]
        hass = Hass(at(MONDAY, "15:04"), {"climate.office": (state, {"temperature": reported})})
        # `repeat` is a dict in HA; Jinja's `.item` reads either.
        repeat = SimpleNamespace(item=["climate.office", wanted])
        return hass.render(step["if"][0]["value_template"], repeat=repeat, trigger={"id": trigger_id})

    def test_a_changed_target_is_sent_whatever_the_baseboard_reports(self):
        # 2026-12-28: away on, off, on within 30 s. Hilo still reported the
        # first 15 when the last one came, so nothing was sent.
        self.assertTrue(self.sends("change", "15", 15.0))
        self.assertFalse(self.sends("change", "15", 15.0, state="unavailable"))
        self.assertFalse(self.sends("change", "unknown", 15.0))

    def test_reasserting_skips_a_baseboard_already_there(self):
        for trigger_id in ("all", "back"):
            self.assertFalse(self.sends(trigger_id, "15", 15.0))
            self.assertTrue(self.sends(trigger_id, "15", 20.0))

    def test_ignores_attribute_only_changes(self):
        condition = automation(self.ALIAS)["conditions"][1]["value_template"]
        hass = Hass(at(MONDAY, "06:30"))
        same = {"id": "change", "from_state": SimpleNamespace(state="21"), "to_state": SimpleNamespace(state="21")}
        moved = {"id": "change", "from_state": SimpleNamespace(state="16"), "to_state": SimpleNamespace(state="21")}
        self.assertFalse(hass.render(condition, trigger=same))
        self.assertTrue(hass.render(condition, trigger=moved))
        self.assertTrue(hass.render(condition, trigger={"id": "all"}))

    def test_stands_down_for_hilo(self):
        condition = automation(self.ALIAS)["conditions"][0]["value_template"]
        self.assertFalse(Hass(at(MONDAY, "06:30"), {"sensor.defi_hilo": "pre_heat"}).render(condition))
        self.assertTrue(Hass(at(MONDAY, "06:30"), {"sensor.defi_hilo": "off"}).render(condition))


class ClearBoosts(unittest.TestCase):
    def test_midnight_clears_all_three(self):
        a = automation("Heating - Clear boosts")
        self.assertEqual(a["triggers"], [{"trigger": "time", "at": "00:00:00"}])
        self.assertEqual(
            set(a["actions"][0]["target"]["entity_id"]),
            {f"input_boolean.heating_boost_{h}" for h in ("living_area", "bedrooms", "office")},
        )


class Learning(unittest.TestCase):
    ALIAS = "Heating - Learn office warm-up rate"
    RUN = {
        "reason": "preheat",
        "since": at(MONDAY, "06:30").timestamp(),
        "from_temp": 18.0,
        "assisted": False,
        "reached": True,
    }
    CLEARED = {"reason": "schedule", "since": None, "from_temp": None, "assisted": False, "reached": False}

    def trigger(self, trigger_id):
        for t in automation(self.ALIAS)["triggers"]:
            if t.get("id") == trigger_id:
                return t
        raise KeyError(trigger_id)

    def hass(self, now, temp, attrs, setpoint, rate):
        return Hass(now, {
            "sensor.office_temperature": temp,
            OFFICE: ("21", attrs),
            "climate.office": ("heat", {"temperature": setpoint}),
            "input_number.heating_rate_office": rate,
            "sensor.defi_hilo": "off",
        })

    def outcome(self, hass, trigger):
        """(condition passes, value written) for a trigger, with HA's variables."""
        a = automation(self.ALIAS)
        v = render_variables(hass, self.ALIAS, trigger)
        return (
            hass.render(a["conditions"][0]["value_template"], trigger=trigger, **v),
            hass.render(a["actions"][0]["data"]["value"], trigger=trigger, **v),
        )

    def render(self, now, temp="20.0", attrs=None, setpoint=21.0, rate="0"):
        """The reached path: the pre-heat gets to its target before the window."""
        hass = self.hass(now, temp, {**self.RUN, **(attrs or {})}, setpoint, rate)
        fired = hass.render(self.trigger("reached")["value_template"])
        return (fired, *self.outcome(hass, {"id": "reached"}))

    def late(self, now, temp, run=None, setpoint=21.0, rate="0"):
        """The late path: the window opens with the pre-heat short of its target."""
        hass = self.hass(now, temp, self.CLEARED, setpoint, rate)
        before = SimpleNamespace(state="21", attributes={**self.RUN, "reached": False, **(run or {})})
        return self.outcome(hass, {"id": "late", "from_state": before})

    def test_learns_a_moving_average(self):
        # 2 °C in 1 h, against the 1.5 seed: 0.7 * 1.5 + 0.3 * 2 = 1.65
        self.assertEqual(self.render(at(MONDAY, "07:30")), (True, True, 1.65))

    def test_skips_short_runs(self):
        self.assertFalse(self.render(at(MONDAY, "06:40"))[1])

    def test_skips_assisted_runs(self):
        self.assertFalse(self.render(at(MONDAY, "07:30"), attrs={"assisted": True})[1])

    def test_skips_a_dial_turned_by_hand(self):
        self.assertFalse(self.render(at(MONDAY, "07:30"), setpoint=19.0)[1])

    def test_clamps(self):
        self.assertEqual(self.render(at(MONDAY, "07:30"), temp="30.0", rate="3")[2], 3)

    def test_late_trigger_is_the_window_opening(self):
        t = self.trigger("late")
        self.assertEqual(
            (t["trigger"], t["entity_id"], t["attribute"], t["from"], t["to"]),
            ("state", OFFICE, "reason", "preheat", "schedule"),
        )

    def test_learns_from_a_late_run(self):
        # 17 -> 20 °C from 06:30 to 08:30 is 1.5 °C/h, against a learned 1.0:
        # 0.7 * 1.0 + 0.3 * 1.5 = 1.15
        r = self.late(at(MONDAY, "08:30"), "20.0", run={"from_temp": 17.0}, rate="1")
        self.assertEqual(r, (True, 1.15))

    def test_skips_an_assisted_late_run(self):
        r = self.late(at(MONDAY, "08:30"), "20.0", run={"from_temp": 17.0, "assisted": True}, rate="1")
        self.assertFalse(r[0])

    def test_skips_a_late_run_that_was_already_learned(self):
        r = self.late(at(MONDAY, "08:30"), "21.0", run={"reached": True}, rate="1")
        self.assertFalse(r[0])

    def test_skips_a_late_run_during_a_challenge(self):
        hass = self.hass(at(MONDAY, "08:30"), "20.0", self.CLEARED, 21.0, "1")
        hass.set("sensor.defi_hilo", "recovery")
        before = SimpleNamespace(state="21", attributes={**self.RUN, "reached": False, "from_temp": 17.0})
        self.assertFalse(self.outcome(hass, {"id": "late", "from_state": before})[0])

    def test_only_rate_owners_learn(self):
        from harness import CONFIG
        learners = {a["alias"] for a in CONFIG["automation"] if a["alias"].startswith("Heating - Learn")}
        self.assertEqual(learners, {
            "Heating - Learn living area warm-up rate",
            "Heating - Learn office warm-up rate",
            "Heating - Learn family room warm-up rate",
        })


if __name__ == "__main__":
    unittest.main()
