---
title: "Pointers"
short: "Pointers"
group: "C Reference"
order: 2
description: "What a pointer is, why every register name in the header is one, and how passing a port or a timer to a function replaces code you would otherwise copy for each one."
outline: deep
---

# Pointers

## What a pointer is

Every variable lives at an address in memory. A pointer is a variable that holds one of those addresses.

![Memory as numbered boxes. At address 0x2000.0004 is x, holding 10. At address 0x2000.0008 is p, holding 0x2000.0004, the address of x; an arrow goes from p to x. uint32_t x = 10; uint32_t *p = &x; then *p is the box p points at, so *p = 25 changes x to 25.](/images/notes/pointer-memory.svg)

```c
uint32_t x = 10;
uint32_t *p = &x;                       // &x: the address of x. p "points to" x
*p = 25;                                // *p: the variable p points to. x is now 25
```

| Write | Means |
| --- | --- |
| `uint32_t *p` | p holds the address of a `uint32_t` |
| `&x` | the address of x |
| `*p` | the variable at the address in p |
| `p->DIR` | the `DIR` field of the struct p points to |

A function gets copies of its arguments. Give it an address instead and it can work on the original: that's all the rest of this page uses.

## Background: registers are pointers

`GPIOF` isn't a special word. The header defines it as a pointer to a struct:

```c
#define GPIOF  ((GPIOA_Type *) 0x40025000)      // Port F's base address
```

`GPIOA_Type` lists the port's registers at the offsets the datasheet gives, so `GPIOF->DIR` is the register `0x400` past Port F's base. Every GPIO port has the **same layout**, so `GPIOA`–`GPIOF` all have the type `GPIOA_Type *`; only the address differs:

![GPIOD and GPIOF are pointers. GPIOD holds 0x4000.7000 and GPIOF holds 0x4002.5000, the base of each port. Both ports have the same register layout: DATA at +0x3FC, DIR at +0x400, PUR at +0x510 and DEN at +0x51C. So port->DIR is the register 0x400 past whichever base the pointer holds: 0x4000.7400 for GPIOD and 0x4002.5400 for GPIOF. One function that takes a port pointer can set up any port.](/images/notes/port-pointers.svg)

The same holds for each kind of peripheral:

| Peripheral | Type | Pointers |
| --- | --- | --- |
| GPIO port | `GPIOA_Type *` | `GPIOA`–`GPIOF` |
| General-purpose timer | `TIMER0_Type *` | `TIMER0`–`TIMER5` |
| UART | `UART0_Type *` | `UART0`–`UART7` |
| ADC | `ADC0_Type *` | `ADC0`, `ADC1` |

So a function can take the peripheral as a parameter, and the same lines work for any copy of it.

## Pass a port

Setting up pins port by port repeats the same register lines:

```c
GPIOF->DIR |= (1 << 1) | (1 << 2) | (1 << 3);        // PF1–PF3: RGB LED
GPIOF->DEN |= (1 << 1) | (1 << 2) | (1 << 3);
GPIOF->DIR &= ~((1 << 4) | (1 << 0));                // PF4, PF0: SW1, SW2
GPIOF->PUR |= (1 << 4) | (1 << 0);
GPIOF->DEN |= (1 << 4) | (1 << 0);
GPIOD->DIR |= 0x0F;                                  // PD0–PD3: four LEDs
GPIOD->DEN |= 0x0F;
GPIOD->DIR &= ~(1 << 6);                             // PD6: a button
GPIOD->PUR |= (1 << 6);
GPIOD->DEN |= (1 << 6);
```

Write the lines once, with the port as a `GPIOA_Type *` parameter:

```c
void port_output(GPIOA_Type *port, uint8_t pins)
{
	port->DIR |= pins;
	port->DEN |= pins;
}

void port_input_pullup(GPIOA_Type *port, uint8_t pins)
{
	port->DIR &= ~pins;
	port->PUR |= pins;
	port->DEN |= pins;
}

port_output(GPIOF, (1 << 1) | (1 << 2) | (1 << 3));  // RGB LED
port_input_pullup(GPIOF, (1 << 4) | (1 << 0));       // SW1, SW2
port_output(GPIOD, 0x0F);                            // PD0–PD3
port_input_pullup(GPIOD, (1 << 6));                  // PD6
```

Each call now says what the pins are for, and no pin can end up in `DIR` but missing from `DEN`. The clock (`SYSCTL->RCGCGPIO`) and the PF0 unlock still come first, as in Experiment 5.

## Pass a timer

Two periodic timers, set up the long way, are the same seven lines twice:

```c
TIMER0->CTL  &= ~(1 << 0);              // Stop while configuring
TIMER0->CFG   = 0x0;                    // 32-bit
TIMER0->TAMR  = 0x2;                    // Periodic
TIMER0->TAILR = 50000000 - 1;           // 1 s at 50 MHz
TIMER0->ICR   = (1 << 0);               // Clear any earlier time-out
TIMER0->IMR  |= (1 << 0);               // Interrupt on time-out
TIMER0->CTL  |= (1 << 0);               // Start

TIMER1->CTL  &= ~(1 << 0);
TIMER1->CFG   = 0x0;
TIMER1->TAMR  = 0x2;
TIMER1->TAILR = 5000000 - 1;            // 100 ms
TIMER1->ICR   = (1 << 0);
TIMER1->IMR  |= (1 << 0);
TIMER1->CTL  |= (1 << 0);
```

With the timer as a `TIMER0_Type *` parameter, only what differs is left in the calls:

```c
void timer_periodic(TIMER0_Type *timer, uint32_t ticks)
{
	timer->CTL  &= ~(1 << 0);           // TAEN = 0: stop while configuring
	timer->CFG   = 0x0;                 // 32-bit
	timer->TAMR  = 0x2;                 // Periodic, counting down
	timer->TAILR = ticks - 1;
	timer->ICR   = (1 << 0);            // TATOCINT: clear any earlier time-out
	timer->IMR  |= (1 << 0);            // TATOIM: interrupt on time-out
	timer->CTL  |= (1 << 0);            // TAEN = 1: start
}

timer_periodic(TIMER0, 50000000);       // 1 s at 50 MHz
timer_periodic(TIMER1, 5000000);        // 100 ms
```

A third timer is one more line, and a fix in `timer_periodic` fixes every timer. Each timer still needs its clock bit in `SYSCTL->RCGCTIMER` first, and its own `NVIC_EnableIRQ(TIMER0A_IRQn)` and handler.

Your own structs work the same way: pass `Button *b` and one function updates every button. See the `Button` example in [C Review](./c-review#structs).

## Check yourself

<PrelabQuiz id="note-pointers" title="Three questions on pointers">

1. `uint32_t x = 7; uint32_t *p = &x; *p = 9;` What is `x` now?
   - [ ] 7
   - [x] 9
   - [ ] The address of p
   - [ ] It doesn't compile
   > `*p` is the variable p points to, which is x.

2. Why can one `port_output(GPIOA_Type *port, uint8_t pins)` set up both Port D and Port F?
   - [ ] It copies the port's registers into RAM first
   - [x] Every port has the same register layout, so `port->DIR` is the same offset from whichever base address `port` holds
   - [ ] `GPIOD` and `GPIOF` are the same address
   - [ ] The compiler writes a separate copy for each port
   > `GPIOD` and `GPIOF` are pointers of the same type to different base addresses; `->DIR` adds 0x400 to either.

3. Which call sets up Timer 2 with `timer_periodic` for 10 ms at 50 MHz?
   - [ ] `timer_periodic(2, 500000);`
   - [x] `timer_periodic(TIMER2, 500000);`
   - [ ] `timer_periodic(&TIMER2, 500000);`
   - [ ] `timer_periodic(TIMER2->CTL, 500000);`
   > `TIMER2` is already a pointer (`TIMER0_Type *`), so it goes in as is. 10 ms × 50 MHz = 500 000 ticks.

</PrelabQuiz>
