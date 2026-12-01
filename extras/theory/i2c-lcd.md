# Inter-Integrated Circuit (I2C) and Character LCD

### The HD44780 LCD

The 16x2 LCD is driven by an **HD44780** controller, or a copy of it: the same commands work on almost every character LCD. The controller refreshes the screen and draws the characters by itself. The program only sends it bytes, and each byte is one of two kinds, chosen by the **RS** (register select) pin:

- **RS = 0, a command:** clear the screen, move the cursor, switch the display on, and so on.
- **RS = 1, a character:** its ASCII code is drawn at the cursor, and the cursor moves one place right.

The byte goes on the data pins, and the LCD reads it when its **E** (enable) pin falls from high to low. A third pin, **RW**, chooses read or write; it stays 0 (write) here. A **V0** pin sets the contrast.

#### 4-bit mode

The LCD has eight data pins, D0 to D7, but it can also run in **4-bit mode**, using only **D4 to D7**. Each byte then goes in two halves, called **nibbles**, upper first:

1. Put RS, and the upper nibble (bits 7 to 4) on D7 to D4. Pulse E: high, then low.
2. Put the lower nibble (bits 3 to 0) on D7 to D4. Pulse E again.

The backpack described below has only eight outputs, so it uses 4-bit mode.

#### Starting the LCD

The LCD powers up in 8-bit mode, so it has to be told to switch, with a fixed sequence:

1. Wait at least **40 ms** after power-up.
2. Send the nibble `0x3` three times: wait **over 4.1 ms** after the first, and **over 100 µs** after the other two. This puts the LCD in a known state, whatever it was doing.
3. Send the nibble `0x2`: 4-bit mode. From now on, every byte goes as two nibbles.
4. Send the commands `0x28` (4-bit, 2 lines, 5x8 dots), `0x0C` (display on, cursor off), `0x06` (cursor moves right), and `0x01` (clear).

Steps 2 and 3 send a **single** nibble each, because the LCD is still in 8-bit mode and reads only D7 to D4.

#### The commands used here

| Command | Code | What it does |
|:---|:--:|:---|
| Clear | `0x01` | Blanks the screen and moves the cursor to row 0, column 0. Takes **1.6 ms**. |
| Home | `0x02` | Moves the cursor to row 0, column 0 without clearing. Takes **1.6 ms**. |
| Entry mode | `0x06` | The cursor moves right after each character |
| Display on | `0x0C` | Display on, cursor hidden (`0x0E` shows it, `0x0F` also blinks it) |
| Function set | `0x28` | 4-bit mode, 2 lines, 5x8 dots |
| Set cursor | `0x80 + address` | Moves the cursor to a DDRAM address (below) |

Every other command takes about 40 µs.

#### Cursor positions: DDRAM addresses

The characters on the screen are kept in the LCD's **DDRAM** (display data RAM), and each position on the screen has an address. The two rows don't follow each other:

| Row | Column 0 | Column 15 | Set cursor command |
|:---|:---|:---|:---|
| 0 (top) | `0x00` | `0x0F` | `0x80 + column` |
| 1 (bottom) | `0x40` | `0x4F` | `0xC0 + column` |

So row 1, column 7 is the command `0xC0 + 7` = `0xC7`. A character stays on the screen until another one is written at its address: printing `9` where `10` was leaves the `0`, and the screen shows `90`.

### What is I2C?

I2C connects a microcontroller to many devices over just two wires:

- **SCL** (serial clock): the master's clock.
- **SDA** (serial data): the data, in both directions.

Every device on the bus connects to the same two wires and has its own **7-bit address**. The **master** (here, the TM4C123) starts every transfer and calls one device by its address; only that device answers. The others ignore the transfer.

![I2C bus: the TM4C123 and every device share SCL and SDA, pulled up to the supply by resistors; each device has its own address](/images/exp13/i2c-bus.svg)

#### Open drain and pull-ups

No device ever drives an I2C line high. Each one can only **pull the line low** or **let it go**; a **pull-up resistor** pulls a released line back high. This is called *open-drain* output, and it's what makes a shared wire safe: if two devices disagree, the line is simply low, and nothing is shorted. It's also why a TM4C123 pin must be set to open drain (`GPIOODR`) for SDA.

The PCF8574 backpack has its own pull-up resistors (usually 4.7 kΩ) to its supply, so no extra parts are needed.

#### One transfer

![One I2C write: START, the 7-bit address 0x27, the R/W bit 0, an ACK from the LCD backpack, the data byte 0x08, another ACK, and STOP](/images/exp13/i2c-frame.svg)

A write of one byte looks like this:

1. **START:** SDA falls while SCL is high. Every device starts listening.
2. **Address:** 7 bits, most significant first, one bit per SCL clock.
3. **R/W bit:** 0 = the master will write, 1 = it will read.
4. **ACK:** the master releases SDA for one clock. The device with that address pulls SDA low to say "I'm here". If no device has that address, SDA stays high: a **NACK**.
5. **Data:** 8 bits, then another ACK from the device.
6. **STOP:** SDA rises while SCL is high. The bus is free again.

Normally SDA only changes while SCL is low, and the receiver reads it while SCL is high. START and STOP are the only times SDA changes while SCL is high, which is how every device recognizes them.

| Mode | SCL rate | Used here |
|:---|:---|:---|
| Standard | 100 kHz | Yes: the PCF8574 is rated for 100 kHz |
| Fast | 400 kHz | Many sensors |
| Fast-mode Plus | 1 MHz | Some devices |

At 100 kHz each bit takes 10 µs, so one byte with its address takes about 20 clocks: **0.2 ms**.

### The PCF8574 I2C LCD backpack

The backpack is a small board soldered onto the LCD's 16 pins. Its main chip, the **PCF8574**, is an *I/O expander*: it has 8 output pins, P0 to P7, and whatever byte you write to it over I2C appears on them. On the backpack, those 8 pins are wired to the LCD:

| PCF8574 pin | Bit | LCD signal |
|:---|:---|:---|
| P7 to P4 | 7 to 4 | D7 to D4 |
| P3 | 3 | Backlight (1 = on) |
| P2 | 2 | E (enable) |
| P1 | 1 | RW (always 0 here) |
| P0 | 0 | RS (0 = command, 1 = character) |

So the LCD runs in [4-bit mode](#_4-bit-mode). The difference is how the pins change: instead of the TM4C123 driving the LCD's pins directly, the driver writes a byte to the PCF8574, and the PCF8574 drives them. Sending one nibble takes three bytes (data with E low, then E high, then E low again), and one character takes two nibbles: six I2C bytes, about **1.2 ms** per character instead of a few microseconds.

The board also has:

- A **blue trimmer potentiometer** for the contrast (the LCD's V0 pin).
- A **jumper** for the backlight.
- Three solder pads, **A0 to A2**, that change the address. Unsoldered, the address is **0x27** for a PCF8574T chip, which is what the lab's boards use. (Boards with a PCF8574AT chip are at **0x3F**.)

| Backpack pin | Connect to |
|:---|:---|
| GND | **GND** |
| VCC | **VBUS** (5 V: the LCD needs it) |
| SDA | **PB3** (I2C0SDA) |
| SCL | **PB2** (I2C0SCL) |

::: info Isn't 5 V too much for the TM4C123?
The backpack's pull-ups go to its own VCC, so SDA and SCL are pulled up to 5 V. PB2 and PB3 are 5 V tolerant (only PB0, PB1, PD4, and PD5 aren't), and in open drain the TM4C123 only ever pulls the lines low, so this is the usual way to connect it.
:::

### The TM4C123 I2C Module

The TM4C123GH6PM has four I2C modules, each able to act as a master or a slave. This experiment uses **I2C0** as a master on its default pins:

| Module | SCL | SDA | PCTL value |
|:---|:---|:---|:---|
| **I2C0** | **PB2** | **PB3** | 3 |
| I2C1 | PA6 | PA7 | 3 |
| I2C2 | PE4 | PE5 | 3 |
| I2C3 | PD0 | PD1 | 3 |

::: warning Avoid I2C3 on the LaunchPad
On the LaunchPad, PD0 and PD1 are connected to PB6 and PB7 through two 0 Ω resistors (R9 and R10), so I2C3 can't be used unless those pins are left alone or the resistors are removed. I2C0 has no such problem.
:::

As a master, the module handles the whole transfer: you write the address, the data, and a command, and it produces START, the clock, the bits, checks the ACKs, and STOP.

### I2C Registers

The I2C0 registers are reached as `I2C0->MSA`, `I2C0->MCS`, and so on (base `0x40020000`). Only the master registers are used here. First, the clock:

#### RCGCI2C — I2C Run Mode Clock Gating

**Register:** `SYSCTL->RCGCI2C` (`0x400FE620`)

Bit *n* enables I2C*n*: bit 0 for I2C0. `SYSCTL->PRI2C` has the matching "ready" bits; the driver waits on it instead of a fixed delay, the same way it waits on `PRGPIO` for Port B.

#### GPIOODR — Open Drain Select

**Register:** `GPIOx->ODR` (`Base + 0x50C`)

Setting bit *n* makes pin *n* open drain. Set it for **SDA only** (PB3). The datasheet says SCL must *not* be open drain: the I2C module drives it with its own active pull-up.

#### I2CMCR — I2C Master Configuration

**Register:** `I2Cx->MCR` (`Base + 0x020`)

**I2CMCR Register — I2C Master Configuration**

| Bits | Field |
| --- | --- |
| 31–7 | reserved |
| 6 | GFE |
| 5 | SFE |
| 4 | MFE |
| 3–1 | reserved |
| 0 | LPBK |

- **Bit 4 (MFE):** master function enable. Write `0x10` to make the module a master.
- **Bit 5 (SFE):** slave function enable; **bit 6 (GFE):** glitch filter; **bit 0 (LPBK):** internal loopback for testing. All 0 here.

#### I2CMTPR — I2C Master Timer Period

**Register:** `I2Cx->MTPR` (`Base + 0x00C`)

**I2CMTPR Register — I2C Master Timer Period**

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7 | HS |
| 6–0 | TPR |

`TPR` sets the SCL rate. Each SCL period is 10 timer periods (6 low and 4 high), and each timer period is `2 × (TPR + 1)` system clocks:

$$
\text{TPR} = \frac{f_{\text{clock}}}{2 \times (6 + 4) \times f_{\text{SCL}}} - 1
$$

At 50 MHz and 100 kHz: $\text{TPR} = 50{,}000{,}000 / 2{,}000{,}000 - 1 = 24$. For 400 kHz it would be about 5.25, so 5 (a bit faster than 400 kHz) or 6 (a bit slower). Leave `HS` (high-speed mode) at 0.

#### I2CMSA — I2C Master Slave Address

**Register:** `I2Cx->MSA` (`Base + 0x000`)

**I2CMSA Register — I2C Master Slave Address**

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7–1 | SA |
| 0 | R/S |

The 7-bit address goes in bits 7:1, so it's **shifted left by one**, and bit 0 chooses the direction: 0 to send (write), 1 to receive (read). For the backpack at 0x27: `I2C0->MSA = 0x27 << 1` = `0x4E`.

#### I2CMDR — I2C Master Data

**Register:** `I2Cx->MDR` (`Base + 0x008`)

**I2CMDR Register — I2C Master Data**

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7–0 | DATA |

The byte to send, written before starting the transfer (or the byte received, after a read).

#### I2CMCS — I2C Master Control/Status

**Register:** `I2Cx->MCS` (`Base + 0x004`)

This register is two registers at one address: **writing** it gives the module a command, and **reading** it returns the status.

**I2CMCS Register — written (control)**

| Bits | Field |
| --- | --- |
| 31–5 | reserved |
| 4 | HS |
| 3 | ACK |
| 2 | STOP |
| 1 | START |
| 0 | RUN |

| Value written | Meaning |
|:---|:---|
| `0x07` (STOP, START, RUN) | A complete transfer of one byte: START, address, data, STOP |
| `0x03` (START, RUN) | START, address, first byte, and keep the bus for more bytes |
| `0x01` (RUN) | Send the next byte in `MDR`, keep the bus |
| `0x05` (STOP, RUN) | Send the last byte, then STOP |

This experiment only uses `0x07`: every byte is its own transfer. The others send several bytes after one address, which is faster, but one byte at a time is simpler and fast enough for the LCD.

**I2CMCS Register — read (status)**

| Bits | Field |
| --- | --- |
| 31–8 | reserved |
| 7 | CLKTO |
| 6 | BUSBSY |
| 5 | IDLE |
| 4 | ARBLST |
| 3 | DATACK |
| 2 | ADRACK |
| 1 | ERROR |
| 0 | BUSY |

| Bit | Name | 1 means |
|:---|:---|:---|
| 0 | BUSY | The module is in the middle of a transfer. While it's 1, the other bits aren't valid. |
| 1 | ERROR | The last transfer failed: the address or the data got no ACK |
| 2 | ADRACK | The address got no ACK: no device has that address |
| 3 | DATACK | The data byte got no ACK |
| 4 | ARBLST | Another master won the bus |
| 6 | BUSBSY | The bus is in use (between a START and a STOP) |
