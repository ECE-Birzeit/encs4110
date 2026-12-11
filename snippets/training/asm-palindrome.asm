        AREA    RESET, CODE, READONLY
        EXPORT  __Vectors
__Vectors
        DCD     0x20001000          ; Initial SP
        DCD     Reset_Handler       ; Reset vector
        ALIGN

        AREA    MYCODE, CODE, READONLY
        ENTRY
        EXPORT  Reset_Handler

; ToUpper(R0 = character) -> R0 = the same letter as a capital; anything else unchanged
ToUpper
        ; Your code
        BX      LR

; StrLen(R0 = string address) -> R0 = number of characters before the 0 byte
StrLen
        ; Your code
        BX      LR

; IsPalindrome(R0 = string address) -> R0 = 1 if it reads the same both ways, else 0.
; Spaces are skipped, and capitals and small letters count as the same.
; It calls StrLen and ToUpper.
IsPalindrome
        ; Your code
        BX      LR

; The main program: for each string in the table STRS,
;   RESULTS[i] = IsPalindrome(STRS[i])       (one byte each)
;   COUNT = how many of them are palindromes
Reset_Handler
        ; Your code
STOP    B       STOP

        AREA    CONSTANTS, DATA, READONLY
STRS    DCD     S0, S1, S2, S3, S4, S5      ; The address of each string
N       EQU     6
S0      DCB     "Level", 0
S1      DCB     "Never odd or even", 0
S2      DCB     "ARM Cortex", 0
S3      DCB     "A", 0
S4      DCB     "Was it a car or a cat I saw", 0
S5      DCB     0                           ; The empty string
        ALIGN

        AREA    MYDATA, DATA, READWRITE
RESULTS SPACE   8                   ; One byte per string (6 used)
COUNT   SPACE   4

        END
