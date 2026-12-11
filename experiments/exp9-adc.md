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
### Lab work 1: Timer-Based Temperature Measurement
Modify Example 2 so that the ADC sampling is triggered by a timer every second, instead of using continuous sampling mode. Connect an analog temperature sensor (e.g., TMP36) to an ADC input channel (such as AIN0 on PE3). Configure the ADC to read the sensor voltage on each timer trigger and calculate the corresponding temperature. Monitor the temperature values in real time by adding the variable `temp` to the Watch window in the debugger.

### Lab work 2: Comparing Two ADC Channels Using Dual Modules
Extend Example 2 to read two different analog inputs using separate ADC modules: use the **ADC0 module** to sample AIN0 (PE3) and the **ADC1 module** to sample AIN1 (PE2), both with sample sequencer 3 (SS3). Configure both ADC modules to use interrupts so that each conversion triggers its respective ISR. In the interrupt handlers, compare the two ADC values and use the result to control LEDs on GPIOF: for example, turn on the green LED if ADC0's value is higher, or turn on the red LED if ADC1's value is higher. This demonstrates simultaneous sampling using both ADC modules. Display both ADC values in the debugger Watch window to observe the comparison in real time.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: is the ADC triggered by a timer, once a second?
- Does the sensor's temperature come out near room temperature?
- Lab work 2: does ADC0 read PE3 and ADC1 read PE2, each through its own interrupt?
- Did you compare the two readings in the Watch window?

</Checklist>
