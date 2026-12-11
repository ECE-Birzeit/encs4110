        AREA    RESET, CODE, READONLY
        EXPORT  __Vectors
__Vectors
        DCD     0x20001000          ; Initial SP
        DCD     Reset_Handler       ; Reset vector
        ALIGN

        AREA    MYCODE, CODE, READONLY
        ENTRY
        EXPORT  Reset_Handler

; Copy(R0 = source address, R1 = destination address, R2 = number of words)
Copy
        ; Your code: copy R2 words from R0 to R1
        BX      LR

; Sort(R0 = array address, R1 = number of words): sorts the signed words in place,
; smallest first, with bubble sort
Sort
        ; Your code
        BX      LR

; The main program: copy ARR into SORTED, sort SORTED,
; then MIN = the smallest value and MAX = the largest
Reset_Handler
        ; Your code
STOP    B       STOP

        AREA    CONSTANTS, DATA, READONLY
ARR     DCD     23, -5, 0, 108, -42, 7, 7, -1, 64, 15
N       EQU     10

        AREA    MYDATA, DATA, READWRITE
SORTED  SPACE   N * 4               ; The sorted copy
MIN     SPACE   4
MAX     SPACE   4

        END
