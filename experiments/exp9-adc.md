---
title: "Analog-to-Digital Converter (ADC)"
short: "ADC"
description: "This experiment introduces analog-to-digital conversion using the TM4C123’s dual 12-bit ADC modules."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.9"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=799"
part: "Part 2: TM4C123 LaunchPad"
---

# Analog-to-Digital Converter (ADC)

This experiment introduces analog-to-digital conversion using the TM4C123’s dual 12-bit ADC modules. You will configure sample sequencers for automatic multi-channel data acquisition, implement both polling and interrupt-driven sampling modes, and interface with analog sensors such as potentiometers and the internal temperature sensor. By the end of this lab, you will understand how to convert continuous analog signals to discrete digital values, configure trigger sources for periodic sampling, and implement sensor interfacing applications that bridge the analog and digital domains.

## Objectives

- Understand analog-to-digital conversion principles including sampling, quantization, and resolution.
- Recognize the architecture of the TM4C123 ADC modules including dual 12-bit converters and shared input channels.
- Configure ADC sample sequencers (SS0-SS3) with different depths and trigger sources.
- Configure GPIO pins for analog input using AFSEL, AMSEL, and DEN registers.
- Implement software-triggered and hardware-triggered ADC conversions.
- Read and interpret ADC conversion results from FIFO registers.
- Convert digital ADC values to physical quantities such as voltage and temperature.
- Implement both polling and interrupt-driven ADC operation modes.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 9 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.9).

- **The ADC is 12-bit:** 0 V reads 0 and 3.3 V reads 4095, so one step is $3.3 / 4096 \approx 0.8$ mV.
- **Pin setup** (PE3 is AIN0): clock to Port E (`RCGCGPIO` bit 4); `AFSEL` = 1, `DEN` = 0, `AMSEL` = 1, `DIR` = 0 for the pin.
- **Sample sequencer 3** takes one sample at a time. Setup, in order: clock (`RCGCADC` bit 0, wait on `PRADC`); `ACTSS` bit 3 = 0 (off); `EMUX` bits 15:12 = trigger (0 = software, `0xF` = always); `SSMUX3` = channel number; `SSCTL3` = END0 (bit 1) and IE0 (bit 2); `ACTSS` bit 3 = 1 (on).
- **Polling:** `PSSI = (1 << 3)` starts a conversion; wait until `RIS` bit 3 is 1; read `SSFIFO3`; clear with `ISC = (1 << 3)`.
- **Interrupts:** `IM |= (1 << 3)` and `NVIC_EnableIRQ(ADC0SS3_IRQn)`. In `ADC0SS3_Handler`, read `SSFIFO3`, then clear `ISC`.
- **Temperature sensor:** set TS0 (bit 3) in `SSCTL3` instead of choosing a pin. Then

$$
\text{TEMP} = 147.5 - \frac{75 \times 3.3 \times \text{ADCCODE}}{4096}\ ^\circ\text{C}
$$
- **TMP36 (an external sensor on a pin):** its output is 0.5 V at 0 °C and rises 10 mV per °C, so

$$
T = \frac{V_{\text{out}} - 0.5}{0.01} = \frac{330 \times \text{ADCCODE}}{4096} - 50\ ^\circ\text{C}
$$
:::

**Lab Notes for this experiment:** [Noisy ADC readings](/notes/adc-noise), [Printing numbers](/notes/printing-numbers), [Timer maths](/notes/timer-maths).

### Pre-lab quiz

Answer these before the lab. Everything you need is in the box above.

<PrelabQuiz id="exp9" title="Before the lab">

1. What does the 12-bit ADC read for 3.3 V?
   - [ ] 4096
   - [x] 4095
   - [ ] 1023
   - [ ] 3300
   > 12 bits give codes 0 to 4095: 0 V reads 0 and 3.3 V reads 4095.

2. About what does it read for 1.65 V?
   - [x] 2048
   - [ ] 1024
   - [ ] 1650
   - [ ] 4095
   > 1.65 V is half of 3.3 V, so about half of 4096. Each step is about 0.8 mV.

3. Which settings make PE3 an analog input?
   - [x] `AFSEL` = 1, `DEN` = 0, `AMSEL` = 1, `DIR` = 0
   - [ ] `AFSEL` = 0, `DEN` = 1, `AMSEL` = 0, `DIR` = 0
   - [ ] `DEN` = 1, `DIR` = 1
   - [ ] Only the clock in `RCGCADC`
   > The digital circuits are turned off (`DEN` = 0) and the analog connection on (`AMSEL` = 1).

4. Why does this lab use sample sequencer 3?
   - [ ] It is the only one with interrupts
   - [x] It takes one sample at a time, which is all one input needs
   - [ ] It is the only one that can read PE3
   - [ ] It is twice as fast as the others
   > Sequencer 3 has a one-entry FIFO: one trigger, one sample, one read of `SSFIFO3`.

5. In polling mode, after `PSSI = (1 << 3)`, how do you know the result is ready?
   - [ ] Wait until `SSFIFO3` is not 0
   - [ ] Read `ACTSS`
   - [x] Wait until bit 3 of `RIS` is 1
   - [ ] Wait a fixed 1 ms
   > `RIS` bit 3 goes to 1 when sequencer 3 finishes. Read `SSFIFO3`, then clear the flag with `ISC = (1 << 3)`.

6. In `ADC0SS3_Handler`, what must you do after reading `SSFIFO3`?
   - [x] Clear the flag with `ISC = (1 << 3)`
   - [ ] Set `PSSI` again
   - [ ] Turn the sequencer off in `ACTSS`
   - [ ] Nothing
   > If the flag isn't cleared, the handler runs again as soon as it returns.

7. How do you read the internal temperature sensor instead of a pin?
   - [ ] Set `SSMUX3` to 0
   - [ ] Connect PE3 to GND
   - [x] Set TS0 (bit 3) in `SSCTL3`
   - [ ] Set `EMUX` to `0xF`
   > TS0 replaces the input channel with the sensor. The code then goes into the TEMP formula.

</PrelabQuiz>

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

This section demonstrates how to configure and use the ADC module on the TM4C123 microcontroller using both polling and interrupt-driven sampling methods. A potentiometer is used as a controllable analog input source by wiring its terminals to 3.3 V and ground, with the adjustable rotor connected to an ADC input such as AIN0 (PE3). Rotating the potentiometer varies the rotor voltage between 0 V and 3.3 V, allowing you to generate different analog levels and observe the corresponding ADC conversion results.

![The potentiometer on the LaunchPad: one outer pin to 3.3V (J1 pin 1), the middle pin (wiper) to PE3, which is AIN0 (J3 pin 9), and the other outer pin to GND (J3 pin 2)](/images/exp9/pot-wiring.svg)

### Example 1: Single ADC Channel Reading (Polling Method)

In this example, you will configure the ADC to read a single analog input channel (AIN0) using sample sequencer 3 (SS3) and turn on an LED if the voltage exceeds a certain threshold.

::: code-group
<<< @/snippets/adc/example1.c{c} [main.c]
<<< @/snippets/adc/example1_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Clocks**

```c
SYSCTL->RCGCGPIO |= (1 << 4) | (1 << 5);
SYSCTL->RCGCADC  |= (1 << 0);
while ((SYSCTL->PRGPIO & 0x30) != 0x30);
while ((SYSCTL->PRADC & (1 << 0)) == 0);
```

Port E (bit 4) holds the input pin and Port F (bit 5) the LED. Their bits together are `0x30`, so one `while` waits for both. ADC0's clock is bit 0 of `RCGCADC`, and `PRADC` says when it's ready.

**Step 2: Make PE3 an analog input**

```c
GPIOE->AFSEL |= (1 << 3);
GPIOE->DEN   &= ~(1 << 3);
GPIOE->AMSEL |= (1 << 3);
GPIOE->DIR   &= ~(1 << 3);
```

`AFSEL` hands PE3 to a peripheral instead of plain GPIO. `DEN` cleared turns off its digital input, and `AMSEL` set connects it to the ADC. PE3 is AIN0.

**Step 3: Set up sample sequencer 3**

```c
ADC0->ACTSS  &= ~(1 << 3);
ADC0->EMUX   &= ~0xF000;
ADC0->SSMUX3  = 0;
ADC0->SSCTL3  = (1 << 1) | (1 << 2);
ADC0->ACTSS  |= (1 << 3);
```

Sequencer 3 takes one sample at a time. It's turned off (`ACTSS` bit 3) while it's set up. Bits 15:12 of `EMUX` cleared mean the software starts each conversion. `SSMUX3 = 0` picks channel 0 (AIN0). In `SSCTL3`, bit 1 (`END0`) makes this the only sample and bit 2 (`IE0`) sets the done flag after it. Then it's turned back on.

**Step 4: Take a reading**

```c
ADC0->PSSI = (1 << 3);
while ((ADC0->RIS & (1 << 3)) == 0);
adc_value = ADC0->SSFIFO3;
ADC0->ISC = (1 << 3);
```

Writing bit 3 of `PSSI` starts a conversion, and the `while` waits until bit 3 of `RIS` says it's done. `SSFIFO3` holds the result, 0 to 4095. Writing bit 3 of `ISC` clears the done flag for the next reading.

**Step 5: Compare it with half scale**

```c
if (adc_value >= 2048)
    GPIOF->DATA |= (1 << 3);
else
    GPIOF->DATA &= ~(1 << 3);
```

2048 is half of 4096, about 1.65 V. Above it the green LED turns on, below it off.
:::

### Example 2: Reading Internal Temperature Sensor

In this example, you will configure the ADC to read the internal temperature sensor using sample sequencer 3 (SS3) and display the temperature value on the debugger using the Watch window.

1. **Start a debug session:** After building the program successfully, start a debug session in Keil uVision IDE (Ctrl + F5).
2. **Add variables to the Watch window:** select the variable name in the code, right-click, and choose "Add to Watch", or enter the variable name in the Watch window manually.
3. **Run the program:** Use the "Run" button (F5) to execute the program. The Watch window will update with the current values of the monitored variables.

::: code-group
<<< @/snippets/adc/example2.c{c} [main.c]
<<< @/snippets/adc/example2_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Set up the ADC for the temperature sensor**

```c
SYSCTL->RCGCADC |= (1 << 0);
while ((SYSCTL->PRADC & (1 << 0)) == 0);

ADC0->ACTSS  &= ~(1 << 3);
ADC0->EMUX   |= 0xF000;
ADC0->SSMUX3  = 0;
ADC0->SSCTL3  = (1 << 1) | (1 << 2) | (1 << 3);
```

The sensor is inside the chip, so only the ADC needs a clock: no pin. `EMUX |= 0xF000` puts `0xF` in sequencer 3's trigger field: it samples again as soon as one sample ends. `SSCTL3` adds bit 3 (`TS0`) to Example 1's two bits, which samples the temperature sensor instead of a channel.

**Step 2: Turn on the interrupt, and start**

```c
ADC0->IM |= (1 << 3);
NVIC_EnableIRQ(ADC0SS3_IRQn);

ADC0->ACTSS |= (1 << 3);
```

Bit 3 of `IM` lets sequencer 3 interrupt, and `NVIC_EnableIRQ(ADC0SS3_IRQn)` lets it reach the CPU. Turning the sequencer on starts the sampling. The main loop is empty.

**Step 3: The handler**

```c
void ADC0SS3_Handler(void)
{
    adc_value = ADC0->SSFIFO3 & 0xFFF;
    temp = 147.5f - (75 * 3.3f * adc_value) / 4096;
    ADC0->ISC = (1 << 3);
}
```

It runs after every conversion. `& 0xFFF` keeps the 12-bit result, the datasheet formula turns it into degrees Celsius, and writing bit 3 of `ISC` clears the flag. Watch `temp` in the Watch window.
:::

<Checklist id="examples" title="Examples checklist">

- Example 1: does the LED turn on once the knob's voltage passes the threshold?
- Did you see the raw ADC value change as you turn the knob?
- Example 2: did you see the temperature in the Watch window?
- Can you say why PE3 needs `AMSEL` set and `DEN` cleared?

</Checklist>

## Lab work
### Lab work 1: Timer-Triggered Temperature with the TMP36

Measure the room temperature with an external **TMP36** sensor on AIN0 (PE3), once a second. Instead of starting each conversion in software or sampling continuously, let **Timer0A start the ADC by itself**: the ADC can take its trigger straight from a timer.

**Wiring.** The TMP36 has three legs. Hold it with the flat side facing you and the legs down: the left leg is **+Vs**, the middle one **Vout**, the right one **GND**.

![The TMP36 temperature sensor seen from its flat side, legs down. Pin 1 on the left, +Vs, goes to 3.3 V on J1 pin 1; pin 2 in the middle, Vout, goes to PE3, which is AIN0, on J3 pin 9; pin 3 on the right goes to GND on J3 pin 2.](/images/exp9/tmp36-wiring.svg)

If the sensor gets hot to the touch, +Vs and GND are swapped: unplug it at once and turn it round.

**The equation.** The TMP36 gives 0.5 V at 0 °C and 10 mV more for every degree:

$$
V_{\text{out}} = 0.5 + 0.01\,T \qquad\Longrightarrow\qquad T = \frac{V_{\text{out}} - 0.5}{0.01} = 100\,V_{\text{out}} - 50
$$

The ADC gives $V_{\text{out}} = \text{ADCCODE} \times 3.3 / 4096$, so

$$
T = \frac{330 \times \text{ADCCODE}}{4096} - 50\ ^\circ\text{C}
$$

At 25 °C the sensor gives 0.75 V, which reads about 931.

**Requirements:**
- Start from Example 2, but read AIN0 (PE3) instead of the internal sensor: set up PE3 as in Example 1, `SSMUX3 = 0`, and don't set `TS0` in `SSCTL3`.
- Timer0A runs in 32-bit periodic mode with a 1 s period, and **triggers the ADC**: `EMUX` field for sequencer 3 = `0x5` (timer), and `TAOTE` (bit 5) set in `TIMER0->CTL`.
- The ADC interrupt handler reads the result, converts it to °C with the equation above, and stores it in `temp`.
- Add `temp` to the Watch window. Hold the sensor between your fingers: it should rise by a few degrees.

::: details Hint: the new register settings
```c
ADC0->EMUX = (ADC0->EMUX & ~0xF000) | 0x5000;   // Sequencer 3 trigger (bits 15:12) = 0x5: timer
ADC0->SSMUX3 = 0;                               // AIN0 (PE3)
ADC0->SSCTL3 = (1 << 1) | (1 << 2);             // END0, IE0: no TS0, so the pin is read

TIMER0->TAILR = 50000000 - 1;                   // 1 s at 50 MHz
TIMER0->CTL  |= (1 << 5) | (1 << 0);            // TAOTE: trigger the ADC; TAEN: start
```
The timer needs no interrupt of its own: each time-out starts one conversion, and the ADC's interrupt tells you it's done.

In the handler: `temp = adc_value * 330.0f / 4096 - 50;`
:::

### Lab work 2: Two Channels on One ADC

Read two analog inputs, **AIN0 (PE3)** and **AIN1 (PE2)**, and compare them. Wire a second potentiometer like the first, with its wiper on **PE2** (J3 pin 8). (The TMP36 from Lab work 1 on PE3 and one potentiometer on PE2 works too.)

There are two ways to read two channels. **Choose either:**

- **Option A: two ADC modules.** The TM4C123 has two ADCs. **ADC0** samples AIN0 and **ADC1** samples AIN1, each with its sequencer 3 and its own interrupt handler (`ADC0SS3_Handler`, `ADC1SS3_Handler`). The two modules convert at the same time.
- **Option B: one module, one sequencer that reads both.** In ADC0, use a sequencer that holds more than one sample, **SS0, SS1 or SS2**, and give it two steps: AIN0, then AIN1. It interrupts once, after the second sample, and the handler reads its FIFO twice. (SS3 can't do this: it holds only one sample.)

**Requirements:**
- Both inputs are sampled continuously (trigger: always), and each result goes in its own variable, `ain0` and `ain1`.
- PE2 is set up as an analog input exactly like PE3.
- The LEDs show which input is higher: **green** if `ain0` is higher, **red** if `ain1` is higher, and **yellow** (red and green) when they are within 50 of each other.
- Add `ain0` and `ain1` to the Watch window, and turn each knob to check.

::: details Hint: Option A, ADC0 and ADC1
Set up ADC1 exactly like ADC0 in Example 2, with its own clock bit and its own channel:
```c
SYSCTL->RCGCADC |= (1 << 0) | (1 << 1);         // Clocks to ADC0 and ADC1
while ((SYSCTL->PRADC & 0x3) != 0x3);           // Wait until both are ready

ADC0->SSMUX3 = 0;                               // ADC0, SS3: AIN0 (PE3)
ADC1->SSMUX3 = 1;                               // ADC1, SS3: AIN1 (PE2)
// EMUX, SSCTL3, IM and ACTSS: the same lines as Example 2, once for ADC0 and once for ADC1

NVIC_EnableIRQ(ADC0SS3_IRQn);                   // Interrupt 17
NVIC_EnableIRQ(ADC1SS3_IRQn);                   // Interrupt 51
```
`ADC0SS3_Handler` reads `ADC0->SSFIFO3` into `ain0` and clears `ADC0->ISC`; `ADC1SS3_Handler` does the same with `ADC1` into `ain1`.
:::

::: details Hint: Option B, one sequencer with two steps
With SS2:
```c
ADC0->ACTSS &= ~(1 << 2);                       // Sequencer 2 off while configuring
ADC0->EMUX  |= 0x0F00;                          // SS2 trigger (bits 11:8): always
ADC0->SSMUX2 = (1 << 4) | 0;                    // Step 0 (bits 3:0): AIN0; step 1 (bits 7:4): AIN1
ADC0->SSCTL2 = (1 << 5) | (1 << 6);             // END1, IE1: the sequence ends, and interrupts, after step 1
ADC0->IM    |= (1 << 2);
NVIC_EnableIRQ(ADC0SS2_IRQn);                   // Interrupt 16
ADC0->ACTSS |= (1 << 2);
```
In `ADC0SS2_Handler`, the FIFO holds the samples in step order:
```c
ain0 = ADC0->SSFIFO2 & 0xFFF;                   // Step 0
ain1 = ADC0->SSFIFO2 & 0xFFF;                   // Step 1
ADC0->ISC = (1 << 2);
```
Each step has its own 4 bits in `SSMUX2` and in `SSCTL2`: step 0 uses bits 3:0, step 1 bits 7:4. Only the **last** step gets `END` and `IE`.

SS1 and SS0 work the same way with their own registers and bit: `SSMUX1`/`SSCTL1`/`SSFIFO1`, `EMUX` bits 7:4, bit 1 in `ACTSS`, `IM` and `ISC`, `ADC0SS1_IRQn` (15); or `SSMUX0`/`SSCTL0`/`SSFIFO0`, `EMUX` bits 3:0, bit 0, `ADC0SS0_IRQn` (14).

| Sequencer | Samples it can hold |
| --- | --- |
| SS0 | 8 |
| SS1 | 4 |
| SS2 | 4 |
| SS3 | 1 |
:::

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: is the TMP36 wired with +Vs on 3.3 V, and does it stay cool?
- Is the ADC triggered by Timer0A once a second, with no software start?
- Does `temp` come out near room temperature, and rise when you hold the sensor?
- Lab work 2: did you use two ADC modules or one sequencer with two steps, and can you say how the other way would differ?
- Do `ain0` and `ain1` follow their own knobs, and do the LEDs show which is higher?

</Checklist>
