# PWM with General-Purpose Timers

### What is PWM?

A **pulse-width modulated** (PWM) signal is a square wave whose *on* time is adjustable. It's described by two numbers:

- **Frequency** $f$ (or period $T = 1/f$): how often the pattern repeats.
- **Duty cycle** $D$: the fraction of each period the signal is high.

$$
D = \frac{t_{\text{high}}}{T} \times 100\%
$$

If the signal switches faster than the load can follow, the load responds to the **average** voltage:

$$
V_{\text{avg}} = D \times V_{\text{high}}
$$

A 25% duty cycle on a 3.3 V pin averages about 0.83 V. An LED switched at 1 kHz flickers too fast for the eye to see, so it simply looks dimmer; a motor's inertia smooths the pulses into a lower speed. The pin itself is still purely digital: either fully on or fully off, which is why PWM wastes almost no power in the switch.

| Application | Typical frequency | What the duty cycle controls |
|:---|:---|:---|
| LED dimming | 500 Hz to 2 kHz | Brightness |
| DC motor (through a driver) | 1 kHz to 20 kHz | Speed |
| Hobby servo | 50 Hz (20 ms period) | Angle: a 1 ms pulse is one end, 2 ms the other |
| Buzzer / tone | 100 Hz to 5 kHz | Pitch comes from the frequency; 50% duty is loudest |

### Brightness is not linear: gamma correction

The eye does not see brightness in proportion to light power: it is far more sensitive to changes in dim light than in bright light. Roughly, the perceived brightness is the light power raised to $1/2.2$, so a 22% duty cycle already looks half as bright as 100%. A fade in equal duty-cycle steps therefore looks bright for most of its length and then drops quickly into darkness.

**Gamma correction** chooses the duty cycle from the brightness the eye should see, a level from 0 to 100:

$$
D = \left(\frac{\text{level}}{100}\right)^{\gamma} \times 100\%, \qquad \gamma \approx 2.2
$$

![Duty cycle against brightness level, without and with gamma correction](/images/extras/pwm/gamma-curve.svg)

Computing a power at run time is slow and always gives the same answers, so the values are worked out once on a PC and stored as a `const` lookup table in flash. The dark end of the curve needs very fine steps (level 1 is 0.004% duty), so gamma correction needs a high-resolution PWM: a 16-bit timer half at 1 kHz has 50,000 counts per period, while an 8-bit PWM's 256 steps would make the bottom of a fade jump.

### Two ways to make PWM on the TM4C123

The TM4C123GH6PM has two kinds of hardware that can generate PWM:

- **General-Purpose Timers (GPTM)** in PWM mode: each 16/32-bit timer gives two PWM outputs (Timer A and Timer B), on the timer's **CCP** pins. This is what this experiment uses, because it builds directly on Experiment 7.
- **Two dedicated PWM modules** (M0PWM and M1PWM) with dead-band, fault inputs, and synchronized outputs, made for motor control and power converters. They are not covered here.

### How GPTM PWM mode works

In PWM mode the timer runs as a 16-bit **down-counter** in periodic mode, exactly like Experiment 7, but instead of interrupting at zero it drives its CCP pin:

1. When the counter **reloads** from `TAILR`, the pin goes **high**.
2. The counter counts down. When it **equals `TAMATCHR`**, the pin goes **low**.
3. The counter reaches 0, reloads, and the cycle repeats.

![GPTM PWM mode: the counter counts down from TAILR to 0; the pin goes high at each reload and low when the counter reaches TAMATCHR](/images/exp11/pwm-mode.svg)

So `TAILR` sets the period and `TAMATCHR` sets where the pin turns off. The pin is high while the counter travels from `TAILR` down to `TAMATCHR`, so a **smaller match value means a longer high time**:

$$
T = \frac{\text{TAILR} + 1}{f_{\text{clock}}}
\qquad
D = \frac{\text{TAILR} - \text{TAMATCHR}}{\text{TAILR} + 1}
$$

Rearranged for the values you write, with $N = \text{TAILR} + 1$ counts per period:

$$
\text{TAILR} = \frac{f_{\text{clock}}}{f_{\text{PWM}}} - 1
\qquad
\text{TAMATCHR} = \text{TAILR} - D \times N
$$

**Worked example:** 1 kHz at 50 MHz with 25% duty. $N = 50{,}000{,}000 / 1{,}000 = 50{,}000$, so `TAILR = 49,999`. The high time is $0.25 \times 50{,}000 = 12{,}500$ counts, so `TAMATCHR = 49,999 − 12,500 = 37,499`.

#### The inverted output: the match is the high time

Setting **`TAPWML`** (bit 6 of `GPTMCTL`; `TBPWML`, bit 14, for Timer B) inverts the output: the pin is **low** from the reload and goes **high** at the match, staying high down to 0. The high time is then the distance from the match to 0, so

$$
\text{TAMATCHR} = D \times N
$$

and a bigger duty cycle is a bigger match value. With the same 1 kHz and 25% duty as above, `TAMATCHR = 12,500`: the high time in counts, written directly. This is the form the experiment uses, because a gamma table of high times can go straight into the match register.

#### 0% and 100%: hand the pin to GPIO

At the two ends the match would have to sit on 0 or on `TAILR`, and Figures 11-6 to 11-8 of the datasheet show that the output there depends on other bits (`TnPLO`, `TnMRSU`) and is easy to get wrong: a 1-clock glitch, or the match ignored. The clean way is to take the pin away from the timer. With its `AFSEL` bit cleared, the pin is plain GPIO again, and `DATA` holds it low (0%) or high (100%). For any duty in between, set `AFSEL` again and the timer drives it. The timer keeps running throughout, so the switch is instant. `DIR` must make the pin an output for this to work.

#### The prescaler is a timer extension in PWM mode

In Experiment 7 the prescaler (`TAPR`) *divided* the clock. **In PWM mode it doesn't**: `TAPR` becomes the top 8 bits of a **24-bit** start value, and a second register, `TAPMR`, becomes the top 8 bits of the match value.

| Register | Bits it supplies | Meaning in PWM mode |
|:---|:---|:---|
| `TAILR` | 15:0 | Low 16 bits of the start (period) value |
| `TAPR` | 23:16 | High 8 bits of the start (period) value |
| `TAMATCHR` | 15:0 | Low 16 bits of the match value |
| `TAPMR` | 23:16 | High 8 bits of the match value |

With 16 bits alone, the longest period at 50 MHz is $65{,}536 / 50{,}000{,}000 \approx 1.31$ ms (763 Hz minimum). With the extension the counter has 24 bits, up to $2^{24} / 50{,}000{,}000 \approx 335$ ms. A 1 kHz signal fits in 16 bits; a 50 Hz servo signal needs the extension: its period is $50{,}000{,}000 / 50 = 1{,}000{,}000$ counts, a start value of $999{,}999$ = `0x0F423F`, so `TAPR = 0x0F` and `TAILR = 0x423F`.

### PWM Registers

Only the registers that are new or behave differently in PWM mode are listed here; `CFG`, `TAILR`, and `CTL`'s enable bit work as in [Experiment 7](/experiments/exp7-timers).

#### GPTMTAMR — Timer A Mode Register

**Register:** `TIMERx->TAMR` — GPTM Timer A Mode (`Base + 0x004`)

**GPTMTAMR Register — Timer A Mode**

| Bits | Field |
| --- | --- |
| 31–12 | reserved |
| 11 | TAPLO |
| 10 | TAMRSU |
| 9 | TAPWMIE |
| 8 | TAILD |
| 7 | TASNAPS |
| 6 | TAWOT |
| 5 | TAMIE |
| 4 | TACDIR |
| 3 | TAAMS |
| 2 | TACMR |
| 1–0 | TAMR |

Three fields select PWM mode:

| Bits | Field | Value for PWM | Meaning |
|:---|:---|:---|:---|
| 3 | TAAMS | 1 | Alternate mode: PWM |
| 2 | TACMR | 0 | Edge-count mode (required for PWM) |
| 1:0 | TAMR | `0x2` | Periodic |

Together: `TIMERx->TAMR = 0x0A`. For Timer B, the same fields are in `TBMR` (`TIMERx->TBMR = 0x0A`).

#### GPTMTAMATCHR — Timer A Match Register

**Register:** `TIMERx->TAMATCHR` — GPTM Timer A Match (`Base + 0x030`)

**GPTMTAMATCHR Register — Timer A Match**

| Bits | Field |
| --- | --- |
| 31–16 | unused in 16-bit mode |
| 15–0 | TAMATCHR[15:0] |

The low 16 bits of the value at which the output goes low; PWM mode always runs the timer as a 16-bit half, so bits 31:16 play no part. Timer B uses `TBMATCHR` (`Base + 0x034`).

#### GPTMTAPR and GPTMTAPMR — Prescaler and Prescale Match

**Registers:** `TIMERx->TAPR` (`Base + 0x038`) and `TIMERx->TAPMR` (`Base + 0x040`)

**GPTMTAPR Register — Timer A Prescale** (in PWM mode: start value bits 23:16)

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7–0 | TAPSR |

**GPTMTAPMR Register — Timer A Prescale Match** (in PWM mode: match value bits 23:16)

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7–0 | TAPSMR |


In PWM mode, bits 7:0 of these registers extend the start value and the match value to 24 bits, as described above. Write 0 to both when the period fits in 16 bits. Timer B uses `TBPR` and `TBPMR`.

#### GPTMCTL — Output Level

**Register:** `TIMERx->CTL` — GPTM Control (`Base + 0x00C`)

**GPTMCTL Register — Timer Control**

| Bits | Field |
| --- | --- |
| 31–15 | reserved |
| 14 | TBPWML |
| 13 | TBOTE |
| 12 | reserved |
| 11–10 | TBEVENT |
| 9 | TBSTALL |
| 8 | TBEN |
| 7 | reserved |
| 6 | TAPWML |
| 5 | TAOTE |
| 4 | RTCEN |
| 3–2 | TAEVENT |
| 1 | TASTALL |
| 0 | TAEN |

Besides `TAEN` (bit 0), PWM mode uses:

- **Bit 6 (TAPWML)**: PWM output level. 0 = as described above (high, then low at the match); 1 = inverted (low, then high at the match).
- **Bit 14 (TBPWML)**: the same for Timer B.

The experiment sets both bits, so the match value is the high time.

### Routing the Timer to a Pin

A pin can be plain GPIO (driven by `DATA`) or connected to one of several peripherals. Two GPIO registers select which:

#### GPIOAFSEL — Alternate Function Select

**Register:** `GPIOx->AFSEL` (`Base + 0x420`)

**GPIOAFSEL Register (Port x) — Alternate Function Select**

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7 | Px7 |
| 6 | Px6 |
| 5 | Px5 |
| 4 | Px4 |
| 3 | Px3 |
| 2 | Px2 |
| 1 | Px1 |
| 0 | Px0 |

Setting bit *n* hands pin *n* to a peripheral. Writing `DATA` no longer changes the pin.

#### GPIOPCTL — Port Control

**Register:** `GPIOx->PCTL` (`Base + 0x52C`)

**GPIOPCTL Register (Port x) — Port Control**

| Bits | Field |
| --- | --- |
| 31–28 | PMC7 |
| 27–24 | PMC6 |
| 23–20 | PMC5 |
| 19–16 | PMC4 |
| 15–12 | PMC3 |
| 11–8 | PMC2 |
| 7–4 | PMC1 |
| 3–0 | PMC0 |

`PMCn` selects the peripheral for pin *n*.

Each pin has a 4-bit field (pin *n* uses bits $4n+3$ to $4n$) that chooses **which** peripheral drives it. For the timer CCP pins on Port F, the value is **7**. Always change only your pin's field:

```c
GPIOF->PCTL = (GPIOF->PCTL & ~0x00000F00) | 0x00000700;   // PF2's field (bits 11:8) = 7
```

`DEN` must still be set, as for any digital pin. `DIR` doesn't matter: the peripheral controls the direction.

#### Which timer drives each LaunchPad LED

The three LEDs happen to sit on timer CCP pins, so every LED can be dimmed in hardware:

| Pin | LED | Timer output | PCTL field | Timer half |
|:---|:---|:---|:---|:---|
| PF1 | Red | T0CCP1 | bits 7:4 = 7 | Timer0 **B** |
| PF2 | Blue | T1CCP0 | bits 11:8 = 7 | Timer1 **A** |
| PF3 | Green | T1CCP1 | bits 15:12 = 7 | Timer1 **B** |

CCP**0** is always Timer **A** and CCP**1** Timer **B**. Because PWM mode needs the timer split into 16-bit halves (`CFG = 0x4`), Timer1 can drive the blue and green LEDs at the same time, each with its own duty cycle.
