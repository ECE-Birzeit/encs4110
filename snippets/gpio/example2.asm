; Example 2: cycle the RGB LED through red, blue, green
        AREA    RESET, CODE, READONLY    ; Code section
        THUMB                            ; Use Thumb instruction set
        EXPORT  __main                   ; Export symbol
__main  PROC
        BL      PF_Init                  ; Initialize Port F
        LDR     R1, =0x40025038          ; DATA masked to PF1-PF3: 0x40025000 + (0x0E << 2)
loop
        MOV     R0, #(1 << 1)            ; PF1: red
        STR     R0, [R1]
        LDR     R0, =10000000            ; Delay count: about 0.6 s at 50 MHz
        BL      DELAY

        MOV     R0, #(1 << 2)            ; PF2: blue
        STR     R0, [R1]
        LDR     R0, =10000000
        BL      DELAY

        MOV     R0, #(1 << 3)            ; PF3: green
        STR     R0, [R1]
        LDR     R0, =10000000
        BL      DELAY
        B       loop                     ; Repeat
        ENDP

DELAY   PROC
        SUBS    R0, R0, #1               ; Decrement counter
        BNE     DELAY                    ; Loop until zero
        BX      LR                       ; Return
        ENDP

PF_Init PROC
        LDR     R1, =0x400FE608          ; RCGCGPIO
        LDR     R0, [R1]
        ORR     R0, R0, #(1 << 5)        ; Bit 5: Port F clock on
        STR     R0, [R1]
        NOP                              ; Give the clock time to start
        NOP
        LDR     R1, =0x40025400          ; GPIODIR, Port F
        LDR     R0, [R1]
        ORR     R0, R0, #0x0E            ; PF1, PF2, PF3 as outputs: (1<<1)|(1<<2)|(1<<3)
        STR     R0, [R1]

        LDR     R1, =0x4002551C          ; GPIODEN, Port F
        LDR     R0, [R1]
        ORR     R0, R0, #0x0E            ; PF1, PF2, PF3 digital
        STR     R0, [R1]
        BX      LR                       ; Return
        ENDP
        END
