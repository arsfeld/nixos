# The heating policy: what each zone should be, and when. Edit here to change
# a schedule; default.nix and _templates.nix turn this into Home Assistant.
#
#   base         °C outside every window (5 is a Hilo baseboard's off)
#   weekday,     [from to °C] windows, "HH:MM",
#   weekend      "24:00" for midnight; they may not wrap midnight. Each is
#                reached *by* `from`: zones with a `rate` pre-heat toward the
#                next warmer window.
#   boost        a one-click input_boolean (cleared at midnight) and its °C
#   away         °C while input_boolean.heating_away is on, whatever the
#                schedule or boost say; 15 unless set here
#   rate         warm-up rate in °C/h: the input_number `helper` (learned by
#                the zone of that name), a `seed` until one is learned, and
#                `maxLead`, the most minutes a pre-heat may start early
#   temperature  the room sensor pre-heat and learning read
#   devices      the baseboards this zone's target drives
#   assist       an entity whose "on" marks a pre-heat as helped, so its
#                rate is not learned
{
  # Heat pump zone. Its own baseboards (living_room_1, dining_room) only
  # close a shortfall or back it up; see default.nix.
  living_area = {
    temperature = "sensor.living_area_temperature";
    base = 18;
    # Comfort windows are targets of 20 or more; the shortfall sensor relies on
    # that, so eco/base targets here must stay below 20.
    weekday = [["07:00" "08:00" 20] ["08:00" "17:00" 19] ["17:00" "20:30" 20]];
    weekend = [["07:00" "20:30" 20]];
    boost = {
      helper = "living_area";
      target = 21;
    };
    rate = {
      helper = "living_area";
      seed = 0.4;
      maxLead = 180;
    };
    assist = "binary_sensor.living_area_shortfall";
  };

  # The heat pump carries the bedrooms; their baseboards are a floor.
  bedrooms = {
    base = 18;
    boost = {
      helper = "bedrooms";
      target = 20;
    };
    devices = ["climate.master_bedroom" "climate.amanda_bedroom" "climate.beas_bedroom"];
  };
  bathroom = {
    base = 19;
    boost = {
      helper = "bedrooms";
      target = 20;
    };
    devices = ["climate.bathroom"];
  };

  # Basement: where the user works. Cold at night every day; 20 08:30-24:00
  # on weekdays and 08:00-22:00 on weekends. No outdoor cap: 20 whatever the
  # weather. Boost (21) is the "too cold" fix. It used to drop to 18 while
  # raider could not hear the phone over Bluetooth; that was removed on
  # 2026-12-08 (worth ~10-20 cents a day, and a phone change broke it).
  office = {
    temperature = "sensor.office_temperature";
    base = 16;
    weekday = [["08:30" "24:00" 20]];
    weekend = [["08:00" "22:00" 20]];
    boost = {
      helper = "office";
      target = 21;
    };
    rate = {
      helper = "office";
      seed = 1.5;
      maxLead = 210;
    };
    devices = ["climate.office"];
  };
  # Its door to the office stays open, so at the office's own temperature its
  # baseboard heated the office too and never stopped (2026-11-26). It is held
  # 2 below the office at every step: window, base, boost and away.
  # test_heating.py checks that across the week.
  bathroom_downstairs = {
    temperature = "sensor.bathroom_downstairs_temperature";
    base = 14;
    away = 13;
    weekday = [["08:30" "24:00" 18]];
    weekend = [["08:00" "22:00" 18]];
    boost = {
      helper = "office";
      target = 19;
    };
    rate = {
      helper = "office";
      seed = 1.5;
      maxLead = 120;
    };
    devices = ["climate.bathroom_downstairs"];
  };

  # Family room (still living_room_2 in HA): too far for the heat pump.
  family_room = {
    temperature = "sensor.living_room_2_temperature";
    base = 16;
    weekday = [["17:00" "20:30" 20]];
    weekend = [["08:00" "20:30" 20]];
    rate = {
      helper = "family_room";
      seed = 1.0;
      maxLead = 240;
    };
    devices = ["climate.living_room_2"];
  };

  # The garage and the workshop hold 15 at all times, whatever the schedule
  # (garage 2026-11-17; the workshop joined it 2026-12-09, until then off).
  garage = {
    base = 15;
    devices = ["climate.garage" "climate.workshop_1" "climate.workshop_2"];
  };
}
