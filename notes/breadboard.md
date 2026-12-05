---
title: "Breadboard Wiring"
short: "Breadboard wiring"
group: "Lab Skills"
order: 2
description: "Wire LEDs, buttons and modules to the LaunchPad on a breadboard: which holes are connected, power and ground rails, the LED resistor, button orientation, pins to avoid, and checking a circuit that doesn't work."
outline: deep
---

# Breadboard Wiring

From the training assignments and Experiment 8 on, parts go on a breadboard and connect to the LaunchPad with jumper wires. Most "my code doesn't work" problems at that stage are a wire in the wrong hole. Ten minutes on this page saves an hour of debugging code that was right all along.

## Inside a breadboard

A breadboard is rows of holes with metal clips underneath that join some of them together. You only need to remember three rules:

![Inside a breadboard. Each numbered column of five holes, a–e, is one connected group; f–j below the centre gap is a separate group. The two long rows at the top and bottom are the power rails: the holes along the red + row are connected, and the holes along the blue - row are connected. On many full-size boards each rail is split in the middle into two halves.](/images/notes/breadboard.svg)

1. **Each short group of 5 holes is connected** (a–e of one column, or f–j). Two leads in the same group are joined; two leads in neighbouring groups are not.
2. **The centre gap separates the two halves.** a–e and f–j of the same column are *not* connected. Chips and buttons sit across the gap so each of their pins gets its own group.
3. **The long rails along the edges carry power** (+, red line) and ground (-, blue line). Every hole along one rail is connected, **but only as far as the middle on many full-size boards** (see below).

### Split rails: two halves

On many full-size breadboards each rail doesn't run the whole length. It is two strips, a left half and a right half, with a break in the middle. The clue is printed on the board: the red and blue lines stop halfway and start again after a gap.

![Power rails on a full-size breadboard. Top: as bought, each rail is two halves. The printed red and blue lines stop in the middle, and the left half of the + rail is not connected to the right half; the same for the - rail. Bottom: a short red wire across the break joins the two halves of the + rail, and a short black wire joins the two halves of the - rail, so each rail runs the whole length.](/images/notes/split-rails.svg)

This catches everyone once. You wire 3.3V and GND to the rails at the left end, plug a part in near the right end, and it gets no power at all. Either:

- **bridge each rail:** one short wire across the break on the + rail, one on the - rail, or
- keep everything that uses the rails on the same half as the power wires.

Not sure which kind your board is? Measure between the two ends of one rail with the multimeter's continuity (beep) mode, board unplugged. No beep means it's split.

::: warning A part with both legs in the same group is shorted
An LED or resistor plugged with both leads in the same group of 5 does nothing: the clip connects its two ends together. Every part must bridge **two different** groups.
:::

## From the LaunchPad to the breadboard

The LaunchPad's header pins stick up from the top of the board. Use **female-to-male** jumper wires: the female end goes on the LaunchPad pin, the male end into the breadboard.

1. **Ground first.** Run a wire from a **GND** pin (J2 pin 1 or J3 pin 2) to the breadboard's **-** rail. Every part's ground goes to that rail.
2. **Power.** Run **3.3V** (J1 pin 1) to the **+** rail for sensors, buttons and potentiometers. Use **VBUS** (J3 pin 1, 5 V from USB) only for parts that need 5 V, like the LCD in [Experiment 8](/experiments/exp8-lcd), and give it its own rail.
3. **Signals.** One wire from each LaunchPad pin you use to its part. Find the pin's header location with the **Pinout** button at the top of every page, or on the [Board Pinout](/setup/pinout) page.

The figure below is the whole setup for the next two sections: the rails, an LED on PD0 and a button on PE0.

![An LED on PD0 and a button on PE0. From the LaunchPad: 3.3V (J1.1) to the + rail and GND (J3.2) to the - rail. PD0 (J3.3) goes to column 6; a 330 ohm resistor joins column 6 to column 10; the LED long leg is in column 10 and its short leg in the - rail. The button sits across the centre gap with legs in columns 15 and 17, rows e and f. PE0 (J2.3) goes under the board to column 15, row j, the group of the bottom-left leg; the diagonally opposite leg, column 17 row e, has a black wire up to the - rail.](/images/notes/led-button.svg)

::: danger Unplug the USB cable while you wire
A wire brushing the wrong pin with the board powered can short 3.3 V or 5 V to ground, or push 5 V into a GPIO pin. Wire with the board unplugged, check, then plug in.
:::

## An LED

A GPIO pin drives an LED through a **resistor** that limits the current. Without it, the LED pulls as much current as the pin can give: it can damage the pin or the LED.

In order along the circuit: **the PD0 pin**, then a **330 Ω resistor**, then the LED's **long leg** (anode); the LED's **short leg** (cathode) goes to the **GND rail**.

![Close-up of an LED on a breadboard. PD0 (J3.3) goes to column 3. A 330 ohm resistor goes from column 3 to column 7. The LED has its long leg (+) in column 7 and its short leg (-), on the flat side of the rim, in the - rail. GND (J3.2) goes to the - rail.](/images/notes/led-close.svg)

- **The LED has a direction.** The **long leg** (anode, +) goes towards the pin, the **short leg** (cathode, -) towards GND. The cathode side of the plastic rim is also flat. Backwards, it simply stays off.
- **330 Ω** is the value used on this site. Anything in the 220 Ω–1 kΩ range works; higher is dimmer.
- The resistor can be on either side of the LED, as long as it's in series.
- Writing 1 to the pin turns the LED on. The code is the same as for the onboard LEDs: `DIR`, `DEN`, then `DATA`.

The [training assignments](/training/counter) show four LEDs wired this way on PD0–PD3.

## A push button

Wire a button between the pin and **GND**, and turn on the pin's internal pull-up (`PUR`). Released, the pull-up holds the pin at 1; pressed, the button connects it to GND and it reads 0. That's exactly how SW1 and SW2 on the board work, so the same code reads it.

```c
GPIOE->DIR &= ~(1 << 0);                // PE0 input
GPIOE->PUR |=  (1 << 0);                // Pull-up: released reads 1
GPIOE->DEN |=  (1 << 0);
if ((GPIOE->DATA & (1 << 0)) == 0) { }  // Pressed: the button pulls it to 0
```

The common 4-leg tactile button has its legs joined **in pairs** inside, and each pair is always connected. Seated across the centre gap the usual way, the joined pairs are the ones that **cross the gap**: the two left legs are one contact, the two right legs the other, and pressing joins them. To be sure it works whichever way round it is:

- Put it **across the centre gap**, and
- use two legs that are **diagonally opposite**. Those are always on different contacts.

If a button reads "pressed" all the time, your two wires are on the same contact: usually both on the left legs, or both on the right. Move one wire to the diagonally opposite leg.

![Close-up of a push button on a breadboard, across the centre gap, legs in columns 5 and 7, rows e and f. Inside the button, the two left legs are joined across the gap, and so are the two right legs; pressing joins the left pair to the right pair. PE0 (J2.3) goes under the board to column 5, row h, the group of the bottom-left leg. A black wire goes from column 7, row a, the group of the top-right leg, to the - rail. GND (J3.2) goes to the - rail.](/images/notes/button-close.svg)

## A potentiometer

A potentiometer has three legs: the two outer legs go to **3.3V** and **GND**, and the middle leg (the wiper) to an analog input. [Experiment 9](/experiments/exp9-adc) has the wiring drawing for PE3 (AIN0). Never connect it to 5 V for the ADC: the input range is 0–3.3 V.

![Close-up of a potentiometer on a breadboard, its three legs in columns 5, 6 and 7 of row e. 3.3V (J1.1) goes to the + rail and GND (J3.2) to the - rail. A red wire joins column 5 to the + rail and a black wire joins column 7 to the - rail. The middle leg, the wiper in column 6, goes to PE3 (AIN0, J3.9).](/images/notes/pot-close.svg)

## Pins to avoid

Not every header pin is free. From the [Board Pinout](/setup/pinout):

| Pins | Why |
| --- | --- |
| PC0–PC3 | The debugger's JTAG pins. Reconfigure them and Keil loses the board. |
| PA0, PA1 | UART0, connected to the USB virtual COM port ([Experiment 10](/experiments/exp10-uart)). |
| PF0, PD7 | Locked: they need unlocking with `LOCK` and `CR` before you can set them up. |
| PB6, PB7 and PD0, PD1 | Joined in pairs by R9 and R10 on the board. Use one pin of each pair. |
| PF0–PF4 | Already used by the onboard RGB LED and buttons. |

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
