# Logic Gates Simulator

Build digital circuits with **AND**, **OR** and **NOT** gates, connect them with wires, flip the input switches and watch the outputs change instantly. Made with plain HTML, CSS and JavaScript (SVG), so there is nothing to install.

Related course topic: Digital Logic

## Team

| # | Name | ID |
|---|------|----|
| 1 | Amr Emad Sabry | 26030011 |
| 2 | Abd Alrahman Sherif | 26030119 |
| 3 | Abd-Allah Salah Mohamed | 26030224 |
| 4 | Abd Alrahman Osama | 26030105 |
| 5 | Sophe hany sophe | 26030033 |

## Run it (Windows)

First **extract the ZIP completely** (right-click, Extract All). Do not run it from inside the ZIP. Then open the extracted folder and double-click **`start.bat`**. It will:

1. Check that Node.js is installed (get the LTS version from https://nodejs.org if it is not).
2. Download the packages listed in `package.json` the first time (`http-server` for the local server and the Inter font). This needs internet once.
3. Start the simulator at http://localhost:5173 and open it in your browser.

Keep the black window open while you use the simulator. Close it or press `Ctrl+C` to stop.

If Node.js is missing, `start.bat` tries Python's built-in server, and if that is missing too it simply opens `index.html` in your browser. The simulator itself needs no packages, so it works either way.

## Run it in Visual Studio Code

1. Open VS Code, then **File > Open Folder...** and choose the `logic-gates-simulator` folder.
2. Open the built-in terminal (`Ctrl+`` ` ``) and run `npm install` once, then `npm start`.
   Or use the **Live Server** extension: right-click `index.html` and choose **Open with Live Server**.

## How to use

| Action | How |
|---|---|
| Add a component | Click it in the left list, or drag it onto the canvas |
| Move a component | Drag it |
| Pan / zoom the canvas | Drag empty space or scroll / `Ctrl` + scroll or the zoom buttons |
| Change an input | Click the switch (0 / 1) |
| Draw a wire | Drag from an output circle to an input circle (or click one, then click the other) |
| Replace a wire | Wire a new output into the same input circle |
| Delete | Select a component or wire and press `Delete`, or right-click it |
| Rename input/output | Select it and press `F2` or click **Rename** |
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y` |
| Save / Open | **Save file** downloads `circuit.json`; **Open file** loads it back |

The right panel shows the circuit status, the Boolean expression of every output, and an automatic truth table (up to 6 inputs). The row matching the current switch positions is highlighted. Your circuit is also saved in the browser automatically.

Wire colors: green = 1, gray = 0. Dashed circles are inputs that are not connected yet (they read as 0).

## Files

| File | Purpose |
|---|---|
| `docs/Logic_Gates_Simulator_Project_Idea.docx` | Project idea document (overview, features, tech stack, plan, team) |
| `start.bat` | One-click setup and launch (Windows) |
| `package.json` | List of packages that `start.bat` installs |
| `index.html` | Page layout |
| `style.css` | Styling |
| `script.js` | Logic engine, drawing, wiring, truth table, save/load |

## How the simulation works

- Every component is an object (`type`, position, and for inputs a `value`). Every wire links one output circle to one input circle.
- `simulate()` evaluates each component recursively from the inputs toward the outputs and remembers results, so each gate is computed once.
- If a wire loops back on itself, the loop is detected and read as 0, and a warning appears in the status panel.
- The truth table runs `simulate()` once for every input combination.
