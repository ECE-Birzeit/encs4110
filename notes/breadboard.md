---
title: "Breadboard Wiring"
short: "Breadboard wiring"
group: "Reference and tools"
order: 5
description: "Wire LEDs, buttons and modules to the LaunchPad on a breadboard: which holes are connected, power and ground rails, the LED resistor, button orientation, pins to avoid, and checking a circuit that doesn't work."
outline: deep
---

# Breadboard Wiring

From the training assignments and Experiment 8 on, parts go on a breadboard and connect to the LaunchPad with jumper wires. Most "my code doesn't work" problems at that stage are a wire in the wrong hole. Ten minutes on this page saves an hour of debugging code that was right all along.

## Inside a breadboard

A breadboard is rows of holes with metal clips underneath that join some of them together. You only need to remember three rules:

![Inside a breadboard. Each numbered column of five holes, a to e, is one connected group; f to j below the centre gap is a separate group. The two long rows at the top and bottom are the power rails: every hole along the red + row is connected, and every hole along the blue - row is connected. On some long boards the rails are split in the middle.](/images/notes/breadboard.svg)

1. **Each short group of 5 holes is connected** (a to e of one column, or f to j). Two leads in the same group are joined; two leads in neighbouring groups are not.
2. **The centre gap separates the two halves.** a to e and f to j of the same column are *not* connected. Chips and buttons sit across the gap so each of their pins gets its own group.
3. **The long rails along the edges are connected end to end**, and are meant for power (+, red line) and ground (-, blue line). On long boards each rail may be cut in the middle: check with a multimeter, or add a short wire across the break.

::: warning A part with both legs in the same group is shorted
An LED or resistor plugged with both leads in the same group of 5 does nothing: the clip connects its two ends together. Every part must bridge **two different** groups.
:::

<Screenshot src="notes/breadboard-back.jpg" alt="The back of a breadboard with the adhesive removed, showing the metal clips under each group of holes and along the rails" kind="Photo placeholder">
A breadboard with its adhesive backing peeled off, showing the metal strips: short vertical ones of 5 holes and the long rail strips along the edges.
</Screenshot>

## From the LaunchPad to the breadboard

The LaunchPad's header pins stick up from the top of the board. Use **female-to-male** jumper wires: the female end goes on the LaunchPad pin, the male end into the breadboard.

1. **Ground first.** Run a wire from a **GND** pin (J2 pin 1 or J3 pin 2) to the breadboard's **-** rail. Every part's ground goes to that rail.
2. **Power.** Run **3.3V** (J1 pin 1) to the **+** rail for sensors, buttons and potentiometers. Use **VBUS** (J3 pin 1, 5 V from USB) only for parts that need 5 V, like the LCD in [Experiment 8](/experiments/exp8-lcd), and give it its own rail.
3. **Signals.** One wire from each LaunchPad pin you use to its part. Find the pin's header location with the **Pinout** button at the top of every page, or on the [Board Pinout](/setup/pinout) page.

::: danger Unplug the USB cable while you wire
A wire brushing the wrong pin with the board powered can short 3.3 V or 5 V to ground, or push 5 V into a GPIO pin. Wire with the board unplugged, check, then plug in.
:::

<Screenshot src="notes/launchpad-to-breadboard.jpg" alt="A LaunchPad wired to a breadboard: a black GND wire to the blue rail, a red 3.3V wire to the red rail, and signal wires to the parts" kind="Photo placeholder">
Top view of a LaunchPad next to a breadboard. A black female-to-male wire from J3 pin 2 (GND) to the - rail, a red one from J1 pin 1 (3.3V) to the + rail, and two coloured signal wires to an LED and a button. Label the header pins.
</Screenshot>

## An LED

A GPIO pin drives an LED through a **resistor** that limits the current. Without it, the LED pulls as much current as the pin can give: it can damage the pin or the LED.

In order along the circuit: **the PD0 pin**, then a **330 ohm resistor**, then the LED's **long leg** (anode); the LED's **short leg** (cathode) goes to the **GND rail**.

- **The LED has a direction.** The **long leg** (anode, +) goes towards the pin, the **short leg** (cathode, -) towards GND. The cathode side of the plastic rim is also flat. Backwards, it simply stays off.
- **330 ohm** is the value used on this site. Any value from 220 ohm to 1 kohm works; higher is dimmer.
- The resistor can be on either side of the LED, as long as it's in series.
- Writing 1 to the pin turns the LED on. The code is the same as for the onboard LEDs: `DIR`, `DEN`, then `DATA`.

The [training assignments](/training/counter) show four LEDs wired this way on PD0 to PD3.

<Screenshot src="notes/led-on-breadboard.jpg" alt="An LED and a 330 ohm resistor on a breadboard, the resistor from the signal wire's group to the LED's long leg, the short leg to the - rail" kind="Photo placeholder">
Close-up: the signal wire from PD0 in column 10, a 330 ohm resistor from column 10 to column 14, the LED's long leg in column 14 and its short leg in the - rail. Point out the long leg and the flat side.
</Screenshot>

## A push button

Wire a button between the pin and **GND**, and turn on the pin's internal pull-up (`PUR`). Released, the pull-up holds the pin at 1; pressed, the button connects it to GND and it reads 0. That's exactly how SW1 and SW2 on the board work, so the same code reads it.

```c
GPIOE->DIR &= ~(1 << 0);                // PE0 input
GPIOE->PUR |=  (1 << 0);                // Pull-up: released reads 1
GPIOE->DEN |=  (1 << 0);
if ((GPIOE->DATA & (1 << 0)) == 0) { }  // Pressed: the button pulls it to 0
```

The common 4-leg tactile button has its legs joined **in pairs** inside: the two legs on each long side are the same contact. To be sure it works whichever way round it is:

- Put it **across the centre gap**, and
- use two legs that are **diagonally opposite**. Those are always on different contacts.

If a button reads "pressed" all the time, it's turned 90 degrees, so your two wires are on the same contact.

<Screenshot src="notes/button-on-breadboard.jpg" alt="A 4-leg push button across the centre gap, a wire from one corner leg to the signal pin and from the diagonally opposite leg to the - rail" kind="Photo placeholder">
Close-up of a tactile button straddling the centre gap. The signal wire from PE0 on the top-left leg's group, a wire from the bottom-right leg's group to the - rail. Highlight the two diagonal legs.
</Screenshot>

## A potentiometer

A potentiometer has three legs: the two outer legs go to **3.3V** and **GND**, and the middle leg (the wiper) to an analog input. [Experiment 9](/experiments/exp9-adc) has the wiring drawing for PE3 (AIN0). Never connect it to 5 V for the ADC: the input range is 0 to 3.3 V.

## Pins to avoid

Not every header pin is free. From the [Board Pinout](/setup/pinout):

| Pins | Why |
| --- | --- |
| PC0 to PC3 | The debugger's JTAG pins. Reconfigure them and Keil loses the board. |
| PA0, PA1 | UART0, connected to the USB virtual COM port ([Experiment 10](/experiments/exp10-uart)). |
| PF0, PD7 | Locked: they need unlocking with `LOCK` and `CR` before you can set them up. |
| PB6, PB7 and PD0, PD1 | Joined in pairs by R9 and R10 on the board. Use one pin of each pair. |
| PF1 to PF4, PF0 | Already used by the onboard RGB LED and buttons. |

## Good wiring habits

- **Colour code:** red for power, black for ground, any other colour for signals. Anyone can then check your board at a glance.
- **Short and flat:** wires that lie flat and go straight are easy to follow and don't get pulled out.
- **One part at a time:** wire one LED, test it, then the next. If something breaks, it's the last thing you added.
- **Take a photo** before you unplug anything, so you can rebuild it next week.

## When it doesn't work

Check in this order, with the board powered:

1. **The rails.** Multimeter on DC volts between the + and - rails: 3.3 V (or 5 V on the VBUS rail)? If not, the power or ground wire is in the wrong place, or a split rail isn't bridged.
2. **The part on its own.** Move the LED's signal wire from the pin straight to the 3.3 V rail. It lights? The LED and resistor are fine. It doesn't? The LED is backwards, or both its legs are in one group.
3. **The pin.** In Keil, **Peripherals → System Viewer → GPIOD** (or the port you use) and tick the pin's `DATA` bit. The LED lights? The wiring is right and the bug is in the code. See [Debugging in Keil](/notes/debugging).
4. **Continuity.** With the board **unplugged**, the multimeter's continuity (beep) mode between the LaunchPad pin and the part's leg confirms the wire really goes where you think. Jumper wires do break inside.

<Screenshot src="notes/multimeter-rails.jpg" alt="A multimeter on DC volts measuring 3.3 V between the + and - rails of the breadboard" kind="Photo placeholder">
A multimeter set to DC volts, red probe in the + rail and black probe in the - rail, the display reading about 3.3 V.
</Screenshot>
