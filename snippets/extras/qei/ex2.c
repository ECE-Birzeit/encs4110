#include "TM4C123.h"

volatile uint32_t position;                         // QEI1->POS: 0 to 79
volatile uint32_t clicks;                           // 0 to 19
volatile uint32_t angle;                            // Degrees: 0 to 355
volatile int32_t  rpm;                              // Speed, negative in reverse

// Every 100 ms: the QEI has copied the window's edge count into SPEED
void QEI1_Handler(void)
{
	QEI1->ISC = (1 << 1);                           // Clear the TIMER interrupt (write 1)

	rpm = QEI1->SPEED * 10 * 60 / 80;               // Edges per window x 10 windows/s x 60 s / 80 edges a turn
	if (QEI1->STAT & (1 << 1))                      // SPEED has no sign: STAT's DIRECTION gives it
		rpm = -rpm;
}

int main(void)
{
	SYSCTL->RCGCGPIO |= (1 << 2) | (1 << 5);        // Clocks to Port C (encoder) and Port F (LEDs)
	SYSCTL->RCGCQEI  |= (1 << 1);                   // Clock to QEI1
	while ((SYSCTL->PRGPIO & 0x24) != 0x24);        // Wait until Ports C and F are ready
	while ((SYSCTL->PRQEI  & (1 << 1)) == 0);       // Wait until QEI1 is ready

	// Port C: change only bits 5 and 6. PC0 to PC3 are the debugger's JTAG pins.
	GPIOC->AFSEL |= (1 << 5) | (1 << 6);            // PC5 (PhA1) and PC6 (PhB1): a peripheral...
	GPIOC->PCTL   = (GPIOC->PCTL & ~(0xFF << 20)) | (0x66 << 20);   // ...QEI1: 6 in both pins' fields
	GPIOC->PUR   |= (1 << 5) | (1 << 6);            // Pull-ups, for encoders without them
	GPIOC->DEN   |= (1 << 5) | (1 << 6);

	GPIOF->DIR |= (1 << 1) | (1 << 3);              // Red (PF1) and green (PF3) LEDs out
	GPIOF->DEN |= (1 << 1) | (1 << 3);

	QEI1->CTL    = (0xF << 16) | (1 << 13) | (1 << 5) | (1 << 3);  // FILTCNT = 15, FILTEN, VELEN, CAPMODE
	QEI1->MAXPOS = 80 - 1;                          // One turn: 20 clicks x 4 edges, 0 to 79
	QEI1->CTL   |= (1 << 0);                        // ENABLE: start counting
	QEI1->POS    = 0;                               // Starting position (only after ENABLE)

	QEI1->LOAD   = SystemCoreClock / 10 - 1;        // Speed window: 5,000,000 clocks = 100 ms
	QEI1->INTEN  = (1 << 1);                        // INTIMER: interrupt at the end of every window
	NVIC_EnableIRQ(QEI1_IRQn);                      // QEI1 is interrupt 38

	while (1)
	{
		position = QEI1->POS;                       // The QEI counts by itself: just read it
		clicks   = position / 4;
		angle    = position * 360 / 80;

		if (QEI1->STAT & (1 << 1))                  // DIRECTION = 1: last moved in reverse
			GPIOF->DATA = (GPIOF->DATA & ~(1 << 3)) | (1 << 1);    // Red
		else                                        // Last moved forward
			GPIOF->DATA = (GPIOF->DATA & ~(1 << 1)) | (1 << 3);    // Green
	}
}
