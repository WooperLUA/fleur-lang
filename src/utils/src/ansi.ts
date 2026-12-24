const CSI = "\x1b[";

export const rgb = (r: number, g: number, b: number): string =>
    `${CSI}38;2;${r};${g};${b}m`;

export const bg_rgb = (r: number, g: number, b: number): string =>
    `${CSI}48;2;${r};${g};${b}m`;

export const ANSI_COLORS = {
    BLACK:   rgb(20, 20, 20),
    RED:     rgb(255, 85, 85),
    GREEN:   rgb(80, 220, 120),
    YELLOW:  rgb(255, 220, 100),
    BLUE:    rgb(100, 150, 255),
    MAGENTA: rgb(255, 121, 198),
    CYAN:    rgb(80, 220, 240),
    WHITE:   rgb(230, 230, 230),
    GRAY:    rgb(150, 150, 150),

    BG_RED:    bg_rgb(255, 85, 85),
    BG_GREEN:  bg_rgb(80, 220, 120),
    BG_YELLOW: bg_rgb(255, 220, 100),
    BG_BLUE:   bg_rgb(100, 150, 255),
} as const;

export const ANSI = {
    RESET:     `${CSI}0m`,
    BOLD:      `${CSI}1m`,
    UNDERLINE: `${CSI}4m`,
    ...ANSI_COLORS,
} as const;
