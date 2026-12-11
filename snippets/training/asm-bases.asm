        AREA    RESET, CODE, READONLY
        EXPORT  __Vectors
__Vectors
        DCD     0x20001000          ; Initial SP
        DCD     Reset_Handler       ; Reset vector
        ALIGN

        AREA    MYCODE, CODE, READONLY
        ENTRY
        EXPORT  Reset_Handler

; DigitChar(R0 = 0 to 15) -> R0 = its character: '0'-'9', then 'A'-'F'
DigitChar
        ; Your code
        BX      LR

; ToBase(R0 = value, R1 = base 2 to 16, R2 = buffer address) -> R0 = number of digits.
; Writes the digits, most significant first, then a 0 byte. A value of 0 gives "0".
; It calls DigitChar.
ToBase
        ; Your code
        BX      LR

; The main program: for each test i,
;   ToBase(VALUES[i], BASES[i], TEXT + i * 36)
;   LENS[i] = the number of digits                  (one byte each)
Reset_Handler
        ; Your code
STOP    B       STOP

        AREA    CONSTANTS, DATA, READONLY
VALUES  DCD     255, 255, 255, 255, 2026, 0, 0xFFFFFFFF, 100
BASES   DCD     2, 8, 10, 16, 16, 2, 16, 3
N       EQU     8

        AREA    MYDATA, DATA, READWRITE
TEXT    SPACE   N * 36              ; 36 bytes per test: up to 32 digits and the 0
LENS    SPACE   8

        END
