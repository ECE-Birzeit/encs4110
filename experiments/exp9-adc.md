---
title: "Analog-to-Digital Converter (ADC)"
short: "ADC"
description: "This experiment introduces analog-to-digital conversion using the TM4C123’s dual 12-bit ADC modules."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.9"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=799"
preview: "/preview/exp9-adc"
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

### Example 2: Reading Internal Temperature Sensor

In this example, you will configure the ADC to read the internal temperature sensor using sample sequencer 3 (SS3) and display the temperature value on the debugger using the Watch window.

1. **Start a debug session:** After building the program successfully, start a debug session in Keil uVision IDE (Ctrl + F5).
2. **Add variables to the Watch window:** select the variable name in the code, right-click, and choose "Add to Watch", or enter the variable name in the Watch window manually.
3. **Run the program:** Use the "Run" button (F5) to execute the program. The Watch window will update with the current values of the monitored variables.

::: code-group
<<< @/snippets/adc/example2.c{c} [main.c]
<<< @/snippets/adc/example2_defines.c{c} [main_defines.c]
:::

### Code Explanation

**Bits:** `(1 << 3)` is used two ways: for PE3 (AIN0) in the Port E registers, and for sample sequencer 3 in `ACTSS`, `PSSI`, `RIS`, `IM` and `ISC`. In `SSCTL3`, bits 1, 2 and 3 are `END0`, `IE0` and `TS0`. The `_defines` version names each of them (`AIN0_PIN`, `SS3`, `SSCTL_END0`, ...).

**GPIO/ADC Setup:** Example 1 enables the `RCGCGPIO` and `RCGCADC` clocks, waits on `PRGPIO` and `PRADC` until they're ready, then puts PE3 into analog mode (`AFSEL`, `DEN`, `AMSEL`, `DIR`). Example 2 reads the internal temperature sensor, not a pin, so it needs only the ADC clock.

**Sequencer Configuration:** `ADC0->ACTSS` disables SS3 while it's being configured, `ADC0->EMUX` selects the trigger source (software in Example 1, continuous in Example 2), `ADC0->SSMUX3 = 0` selects input channel AIN0, and `ADC0->SSCTL3` marks the sample as the end of the sequence (and, in Example 2, also sets `TS0`, which samples the internal temperature sensor instead of the channel, and `IE0` for its interrupt).

**Example 1 — Polling:** The main loop writes `ADCPSSI` to start a conversion, spins on `ADCRIS` until the raw-status bit for SS3 is set, reads the result from `ADCSSFIFO3`, and clears the flag via `ADCISC`, all under software control with no interrupt involved.

**Example 2 — Interrupt-Driven:** `ADC0->IM` unmasks the SS3 interrupt and `NVIC_EnableIRQ(ADC0SS3_IRQn)` enables it in the NVIC. Because `EMUX` is set to continuous mode, the ADC keeps sampling on its own and `ADC0SS3_Handler()` fires after every conversion: it reads `SSFIFO3`, converts the result to a temperature, and clears the interrupt flag via `ADCISC`. The main loop does nothing but wait.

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
