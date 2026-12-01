// #region full
#include "TM4C123.h"

// ============================================================================
// Provided: the board. You shouldn't need to change anything in this part.
// ============================================================================

#define RED    (1 << 1)                     // PF1
#define BLUE   (1 << 2)                     // PF2
#define GREEN  (1 << 3)                     // PF3

volatile uint32_t ms;                       // Milliseconds since reset: read it, don't write it

void on_press(int button);                  // Yours, below: called once per press, 0 = SW1, 1 = SW2

// Light exactly these LEDs and no others: set_leds(GREEN), set_leds(RED | GREEN), set_leds(0)
void set_leds(uint32_t leds)
{
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | (leds & 0x0E);
}

// Buttons, debounced as in the Lab Note "Debouncing with SysTick", Example 2
const uint32_t pin[2] = { (1 << 4), (1 << 0) };     // SW1 = PF4, SW2 = PF0
volatile uint32_t up_ms[2];

void GPIOF_Handler(void)
{
	for (int b = 0; b < 2; b++)
		if (GPIOF->MIS & pin[b])
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM &= ~pin[b];           // Ignore this button's bounces until SysTick unmasks it
			up_ms[b] = 0;
			on_press(b);
		}
}

void SysTick_Handler(void)                  // Every 1 ms
{
	ms++;
	for (int b = 0; b < 2; b++)
	{
		if (GPIOF->IM & pin[b])
			continue;
		if ((GPIOF->DATA & pin[b]) == 0)
			up_ms[b] = 0;
		else if (++up_ms[b] == 20)          // Released and quiet for 20 ms: listen again
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM |= pin[b];
		}
	}
}

void board_init(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->LOCK = 0x4C4F434B;                       // Unlock PF0 (SW2)
	GPIOF->CR  |= (1 << 0);
	GPIOF->LOCK = 0;

	GPIOF->DIR |= 0x0E;                             // LEDs out
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // Buttons in, with pull-ups
	GPIOF->PUR |= (1 << 4) | (1 << 0);
	GPIOF->DEN |= 0x0E | (1 << 4) | (1 << 0);

	GPIOF->IS  &= ~((1 << 4) | (1 << 0));           // Falling edge: a press
	GPIOF->IBE &= ~((1 << 4) | (1 << 0));
	GPIOF->IEV &= ~((1 << 4) | (1 << 0));
	GPIOF->ICR  = (1 << 4) | (1 << 0);
	GPIOF->IM  |= (1 << 4) | (1 << 0);
	NVIC_EnableIRQ(GPIOF_IRQn);

	SysTick_Config(SystemCoreClock / 1000);         // The 1 ms clock
	NVIC_SetPriority(SysTick_IRQn, 0);              // Same priority as the buttons
}

// ============================================================================
// Yours
// ============================================================================

// ============================================================================
// Provided: the I2C LCD (the I2C LCD experiment, Example 2), on PB2 (SCL) and PB3 (SDA)
// ============================================================================

void delay_ms(uint32_t n)                   // Never call it (or any LCD function) from a handler
{
	uint32_t start = ms;
	while (ms - start < n);
}

void i2c_init(void)
{
	SYSCTL->RCGCI2C  |= (1 << 0);
	SYSCTL->RCGCGPIO |= (1 << 1);
	while ((SYSCTL->PRGPIO & (1 << 1)) == 0);
	while ((SYSCTL->PRI2C  & (1 << 0)) == 0);
	GPIOB->AFSEL |= (1 << 2) | (1 << 3);
	GPIOB->PCTL   = (GPIOB->PCTL & ~(0xFF << 8)) | (0x33 << 8);
	GPIOB->ODR   |= (1 << 3);
	GPIOB->DEN   |= (1 << 2) | (1 << 3);
	I2C0->MCR  = (1 << 4);
	I2C0->MTPR = 24;
}

void i2c_write(uint8_t data)                // One byte to the backpack at 0x27
{
	I2C0->MSA = 0x27 << 1;
	I2C0->MDR = data;
	I2C0->MCS = 0x07;
	while ((I2C0->MCS & 1) == 0);
	while (I2C0->MCS & 1);
}

void lcd_nibble(uint8_t n, uint8_t rs)
{
	uint8_t out = (n << 4) | rs | (1 << 3);
	i2c_write(out);
	i2c_write(out | (1 << 2));
	i2c_write(out);
}

void lcd_cmd(uint8_t c)
{
	lcd_nibble(c >> 4, 0);
	lcd_nibble(c & 0x0F, 0);
	if (c <= 0x02)
		delay_ms(2);
}

void lcd_char(char c)
{
	lcd_nibble(c >> 4, 1);
	lcd_nibble(c & 0x0F, 1);
}

void lcd_init(void)                         // After board_init(): it needs the 1 ms clock
{
	i2c_init();
	delay_ms(50);
	lcd_nibble(0x03, 0); delay_ms(5);
	lcd_nibble(0x03, 0); delay_ms(1);
	lcd_nibble(0x03, 0); delay_ms(1);
	lcd_nibble(0x02, 0); delay_ms(1);
	lcd_cmd(0x28); lcd_cmd(0x0C); lcd_cmd(0x06); lcd_cmd(0x01);
}

void lcd_at(uint8_t row, uint8_t col)       // Row 0 or 1, column 0 to 15
{
	lcd_cmd((row == 0 ? 0x80 : 0xC0) + col);
}

void lcd_print(const char *s)
{
	while (*s)
		lcd_char(*s++);
}
// #region yours
// The time, in hundredths of a second
volatile uint32_t cs;


void on_press(int button)
{
	// SW1: start or stop.  SW2: a lap while running, reset while stopped.
	// Keep it short: no LCD functions in here.
	(void)button;
}

int main(void)
{
	board_init();
	lcd_init();
	lcd_at(0, 0);
	lcd_print("STOP  00:00.00");

	// Something has to count cs every 10 ms while running: SysTick, or a timer (Experiment 7)?

	while (1)
	{
		// Redraw the time when it has changed, at most every 50 ms or so
	}
}
// #endregion yours
// #endregion full
