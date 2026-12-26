TM4C123 Simulator, browser edition, as a static site (scripts/build-static.mjs)

Serve this folder from any static web host, for example as /simulator/ on the
ENCS4110 site. The simulator compiles and runs student code in the browser
tab: there is no server and no API. Nothing is bundled or minified. Each file
is the simulator repository's apps/web file of the same path, unchanged except
where the build says so (scripts/build-static.mjs), or marked as generated.

index.html                 The simulator. index.html?example=<id> opens an
                           example with its circuit wired (lab8-lcd, ...).
styles.css                 The page: layout, panels, toolbar, controls.
app.js                     The page's code: editor, toolbar, Run and Stop,
                           console, the panels; it talks to /api/.
*.js beside app.js         Parts of the page: the Example menu, project
                           files, saved drafts, registers, Watch, the Serial
                           terminal, diagnostics, C highlighting, layout.
board/                     The LaunchPad drawing and its pin map.
workspace/                 The breadboard: parts, wires, the circuit and its
                           analog values, the LCD and the displays.
offline/                   The engine in the tab: transport.js answers the
                           page's /api/ requests here; machine, core, timers,
                           ADC, UART and the C library model the TM4C123.
offline/cc/                The C compiler and the assembler.
offline/assets.js          Generated: the examples, headers and device
offline/assets/            sources, one module per example.
                           The code of the course's examples is not here: the
                           site puts it in from snippets/ when it is built
                           (.vitepress/simulator-examples.mts). Only the Lab 5
                           programs, adapted for GCC, and the three optional
                           projects are kept here.

The license notices of the course code are at the top of index.html and of
each example's module. Student work is saved in the browser for this site.
