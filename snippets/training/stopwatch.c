// #region full
#include "TM4C123.h"

// ============================================================================
// Provided: a 1 ms clock and the I2C LCD (the I2C LCD experiment), on PB2 (SCL) and PB3 (SDA)
// ============================================================================

volatile uint32_t ms;

void SysTick_Handler(void)                  // Every 1 ms. Add your debouncing here too.
{
	ms++;
}

void delay_ms(uint32_t n)                   // Never from a handler: SysTick can't run there
{
	uint32_t start = ms;
	while (ms - start < n);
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

void lcd_cmd(uint8_t cmd)
{
	lcd_nibble(cmd >> 4, 0);
	lcd_nibble(cmd & 0x0F, 0);
	if (cmd <= 0x02)
		delay_ms(2);
}

void lcd_char(char ch)
{
	lcd_nibble(ch >> 4, 1);
	lcd_nibble(ch & 0x0F, 1);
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

void LCD_Config(void)                       // After SysTick_Config: it needs the 1 ms clock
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

	delay_ms(50);
	lcd_nibble(0x03, 0); delay_ms(5);
	lcd_nibble(0x03, 0); delay_ms(1);
	lcd_nibble(0x03, 0); delay_ms(1);
	lcd_nibble(0x02, 0); delay_ms(1);
	lcd_cmd(0x28); lcd_cmd(0x0C); lcd_cmd(0x06); lcd_cmd(0x01);
}

// #region yours
// ============================================================================
// Yours
// ============================================================================
volatile uint32_t cs;                       // The time, in hundredths of a second

void PORTS_Config(void)
{
	// Port F: SW1 and SW2
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void Timer_Config(void)
{
	// Timer0A: periodic, every 10 ms, with its interrupt
}

void GPIOF_Handler(void)
{
	// SW1: start or stop. SW2: lap while running, reset while stopped.
	// No LCD functions here.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// While running: one more hundredth
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	SysTick_Config(SystemCoreClock / 1000);     // The 1 ms clock, for delay_ms() and the debouncing
	NVIC_SetPriority(SysTick_IRQn, 0);
	LCD_Config();
	Timer_Config();
	lcd_at(0, 0);
	lcd_print("STOP  00:00.00");

	while (1)                                   // The LCD is too slow for a handler: redraw here
	{
		// When the time or the laps have changed, redraw what changed
	}
}
// #endregion yours
// #endregion full
