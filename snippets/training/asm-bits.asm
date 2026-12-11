        AREA    RESET, CODE, READONLY
        EXPORT  __Vectors
__Vectors
        DCD     0x20001000          ; Initial SP
        DCD     Reset_Handler       ; Reset vector
        ALIGN

        AREA    MYCODE, CODE, READONLY
        ENTRY
        EXPORT  Reset_Handler

; CountOnes(R0 = word) -> R0 = how many of its 32 bits are 1
CountOnes
        ; Your code: look at each bit in turn and count the 1s
        BX      LR

; The main program: for each word i in WORDS,
;   COUNTS[i] = CountOnes(WORDS[i])          (one byte each)
;   bit i of PARITY = 1 if that count is odd
;   TOTAL = all the counts added up
Reset_Handler
        ; Your code
STOP    B       STOP

        AREA    CONSTANTS, DATA, READONLY
WORDS   DCD     0x0000000F, 0x80000001, 0x12345678, 0x00000007
        DCD     0xFFFFFFFF, 0x00000000, 0xF0000001
N       EQU     7

        AREA    MYDATA, DATA, READWRITE
COUNTS  SPACE   8                   ; One byte per word (7 used)
PARITY  SPACE   4                   ; Bit i: 1 if word i has an odd number of 1s
TOTAL   SPACE   4                   ; Sum of all the counts

        END
