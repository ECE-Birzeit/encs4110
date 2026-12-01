; Example 1: blink the red LED (PF1)
        AREA    RESET, CODE, READONLY    ; Code section
        THUMB                            ; Use Thumb instruction set
        EXPORT  __main                   ; Export symbol

__main  PROC
        LDR     R1, =0x400FE608          ; RCGCGPIO: clock gating for the GPIO ports
        LDR     R0, [R1]                 ; Read current value
        ORR     R0, R0, #(1 << 5)        ; Bit 5: Port F clock on
        STR     R0, [R1]                 ; Write back
        NOP                              ; Give the clock time to start
        NOP

        LDR     R1, =0x40025400          ; GPIODIR, Port F
        LDR     R0, [R1]
        ORR     R0, R0, #(1 << 1)        ; PF1 as output
        STR     R0, [R1]

        LDR     R1, =0x4002551C          ; GPIODEN, Port F
        LDR     R0, [R1]
        ORR     R0, R0, #(1 << 1)        ; PF1 digital
        STR     R0, [R1]

        LDR     R1, =0x40025008          ; DATA masked to PF1: 0x40025000 + (0x02 << 2)
loop
        MOV     R0, #(1 << 1)            ; PF1 high: red LED on
        STR     R0, [R1]
        LDR     R0, =1000000             ; Delay count: about 60 ms at 50 MHz
        BL      DELAY

        MOV     R0, #0                   ; PF1 low: red LED off
        STR     R0, [R1]
        LDR     R0, =1000000
        BL      DELAY

        B       loop                     ; Repeat
        ENDP

DELAY   PROC
        SUBS    R0, R0, #1               ; Decrement counter
        BNE     DELAY                    ; Loop until zero
        BX      LR                       ; Return
        ENDP
        END
