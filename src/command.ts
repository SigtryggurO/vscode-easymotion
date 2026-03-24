import * as vscode from 'vscode';

export enum SearchMode
{
    TokenStart,
    TokenEnd,
    InnerWords,
    All,
    Count
}

class Position
{
    line = 0;
    offset = 0;
    combo = '';
}

function isCharWhitespace(c: number)
{
    // Space, carriage return, line feed, tab
    return c === 32 || c === 13 || c === 10 || c === 9;
}

function isCharNumber(c: number)
{
    return c >= 48 && c <= 57;
}

function isCharUpperAlpha(c: number)
{
    return c >= 65 && c <= 90;
}

function isCharLowerAlpha(c: number)
{
    return c >= 97 && c <= 122;
}

function isCharAlpha(c: number)
{
    return isCharUpperAlpha(c) || isCharLowerAlpha(c);
}

function isCharUnderscore(c: number)
{
    return c === 95;
}

function isValidIdentifierCharacter(c: number)
{
    return isCharAlpha(c) || isCharNumber(c) || isCharUnderscore(c);
}

function isWordChangeBetweenCharacters(c1: number, c2: number)
{
    return (isCharAlpha(c1) !== isCharAlpha(c2))
        || (isCharNumber(c1) !== isCharNumber(c2))
        || (isCharLowerAlpha(c1) && isCharUpperAlpha(c2))
    ;
    // return isCharAlpha(c) || isCharNumber(c) || isCharUnderscore(c);
}

function findCandidatePositions(editor: vscode.TextEditor, context: ActiveCommandContext, config: Configuration)
{
    const start = new Date();
    const positions : Position[] = [];
    try
    {
        for(const range of editor.visibleRanges)
        {
            for(let lineIndex = range.start.line; lineIndex <= range.end.line; lineIndex++)
            {
                const line = editor.document.lineAt(lineIndex);

                let didFindAnyWords = false;
                let tokenStart : number | null = null;
                for(let lineCursor = line.firstNonWhitespaceCharacterIndex; lineCursor <= line.text.length; ++lineCursor)
                {
                    const c = lineCursor === line.text.length ? '\n'.charCodeAt(0) : line.text.charCodeAt(lineCursor);
                
                    if (tokenStart === null)
                    {
                        if (isCharWhitespace(c)) continue;
                        if (isValidIdentifierCharacter(c))
                        {
                            didFindAnyWords = true;
                            tokenStart = lineCursor;
                        }
                        // TODO: Should we have a separate, symbols-only mode?
                    /*
                    else 
                    {
                        const pos = new Position();
                        pos.line = lineIndex;
                        pos.offset = i;
                        positions.push(pos);
                    }*/
                    }
                    else if (!isValidIdentifierCharacter(c))
                    {
                        switch(context.searchMode)
                        {
                        case SearchMode.TokenStart:
                        case SearchMode.TokenEnd:
                        {
                            const pos = new Position();
                            pos.line = lineIndex;
                            pos.offset = context.searchMode === SearchMode.TokenEnd ? lineCursor : tokenStart;
                        
                            // Don't bother pushing the position if it's the same as the cursor
                            if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                            {
                                positions.push(pos);
                            }
                            break;
                        }
                        case SearchMode.InnerWords:
                        case SearchMode.All:
                        // case SearchMode.WordEnd:
                        {
                            console.log(`searching for words in token \`${line.text.substring(tokenStart, lineCursor)}\``);
                            let tempPositions: Position[] = [];
                            if (context.searchMode === SearchMode.All)
                            {
                                {
                                    const pos = new Position();
                                    pos.line = lineIndex;
                                    pos.offset = tokenStart;
                        
                                    // Don't bother pushing the position if it's the same as the cursor
                                    if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                                    {
                                        tempPositions.push(pos);
                                    }
                                }
                                {
                                    const pos = new Position();
                                    pos.line = lineIndex;
                                    pos.offset = lineCursor;
                            
                                    // Don't bother pushing the position if it's the same as the cursor
                                    if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                                    {
                                        positions.push(pos);
                                    }
                                }
                            }
                        
                            // Detect word start/end positions in the token
                            let wordStart = tokenStart;
                            let prevWordChar = line.text.charCodeAt(wordStart);
                            for(let tokenCursor = tokenStart + 1; tokenCursor < lineCursor; ++tokenCursor)
                            {
                                const wordChar = line.text.charCodeAt(tokenCursor);
                                if (isWordChangeBetweenCharacters(prevWordChar, wordChar))
                                {
                                    const pos = new Position();
                                    pos.line = lineIndex;
                                    // pos.offset = context.searchMode === SearchMode.WordEnd ? tokenCursor : wordStart;
                                    pos.offset = tokenCursor;
                                
                                    // console.log(`${pos.offset} change detected at offset ${tokenCursor - tokenStart} (${prevWordChar} -> ${wordChar}), emitting @ ${wordStart}`);
                                    tempPositions.push(pos);
                                    wordStart = tokenCursor;
                                }
                                prevWordChar = wordChar;
                            }

                            for(let i = 0; i < tempPositions.length; ++i)
                            {
                                const pos = tempPositions[i];
                                // Don't bother pushing the position if it's the same as the cursor
                                // if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                                {
                                    positions.push(pos);
                                }
                            }
                            break;
                        }
                        }

                        tokenStart = null;
                    }
                }

                if (tokenStart)
                {
                    const pos = new Position();
                    pos.line = lineIndex;
                    pos.offset = tokenStart;
                
                    // Don't bother pushing the position if it's the same as the cursor
                    if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                    {
                        positions.push(pos);
                    }
                    tokenStart = null;
                }

                // If there were no words in the line and the line is non-empty, then add it as a jump position
                if (!didFindAnyWords && config.AllowJumpingToWordlessLine)
                {
                    const pos = new Position();
                    pos.line = lineIndex;
                    pos.offset = line.text.length;
                    
                    // Don't bother pushing the position if it's the same as the cursor
                    if (!(pos.line === editor.selection.start.line && pos.offset === editor.selection.start.character))
                    {
                        positions.push(pos);
                    }
                }
            }
        }

        // Tuned these keys by hands based on an American English keyboard.
        // This is a good candidate for configuration so that we can better
        // support other keyboard layouts.
        const singleCharacterSet = 'fjrudkeislwoaqghtyp';
        const doubleCharacterSet = 'vncmxzb,;\'[*+-';

        const selection = editor.selection;
        const sorted = positions.sort((a, b)=>
        {
            if (a.line === b.line)
            {
                const aDist = Math.abs(a.offset - selection.start.character);
                const bDist = Math.abs(b.offset - selection.start.character);
                if (aDist < bDist) return -1;
                if (bDist < aDist) return 1;
                return 0;
            }

            const aDist = Math.abs(a.line - selection.start.line);
            const bDist = Math.abs(b.line - selection.start.line);
            if (aDist < bDist) return -1;
            if (bDist < aDist) return 1;
            return 0;
        });

        let singleCharIndex = 0;
        let doubleCharIndex = -1;

        for(let i = 0; (i < positions.length) && (doubleCharIndex < doubleCharacterSet.length); ++i) 
        {
            let combo = '';
            if (doubleCharIndex >= 0)
            {
                combo += doubleCharacterSet.charAt(doubleCharIndex);
            }

            combo += singleCharacterSet.charAt(singleCharIndex);

            ++singleCharIndex;
            if (singleCharIndex >= singleCharacterSet.length)
            {
                singleCharIndex = 0;
                ++doubleCharIndex;
            }
            positions[i].combo = combo;
        }

        return positions;
    }
    finally
    {
        console.log(`${(new Date().getTime() - start.getTime()) / 1000} seconds to generate candidate positions, ${positions.length} found`);
    }
}

function clearDecorations(config: Configuration, editor: vscode.TextEditor)
{
    editor.setDecorations(config.UnfocusedDecoration, []);
    editor.setDecorations(config.Decoration, []);
}

function decoratePositions(config: Configuration, context: ActiveCommandContext, editor: vscode.TextEditor, positions: Position[])
{
    const backgroundDecorations: vscode.DecorationOptions[] = [];

    backgroundDecorations.push
    (
        {
            range: new vscode.Range(0, 0, editor.document.lineCount - 1, editor.document.lineAt(editor.document.lineCount - 1).text.length)
        }
    );

    if (context.isEnteringFilter) return;

    const decorationsArray: vscode.DecorationOptions[] = [];
    const darkColors = config.Styles?.dark?.colors ?? DEFAULT_STYLES.dark.colors;
    const lightColors = config.Styles?.light?.colors ?? DEFAULT_STYLES.light.colors;

    const colorKind = vscode.window.activeColorTheme.kind;
    const colors = (colorKind === vscode.ColorThemeKind.Light) ? lightColors : darkColors;

    for(let i = 0; i < positions.length; i++)
    {
        const pos = positions[i];
        const valueToSub = 1 + (context.keyMelody.length);
        
        // TODO: Maybe toggle this with some configuration option?
        const textToDraw = pos.combo.substr(context.keyMelody.length, pos.combo.length - context.keyMelody.length);

        // const textToDraw = pos.combo;
        const tgColor = colors[(pos.combo.length - valueToSub) % colors.length];

        const baseStyling: vscode.ThemableDecorationAttachmentRenderOptions = {
            border: '0 0 0 2px',
            borderColor: '#cccccc',
            fontWeight: 'bold',
            contentText: textToDraw,
            color: tgColor,
            width: '0px'
        };
        const darkStyling: vscode.ThemableDecorationAttachmentRenderOptions = {
            ...baseStyling,
            ...config.Styles?.dark ?? {},
            color: tgColor
        };
        const lightStyling: vscode.ThemableDecorationAttachmentRenderOptions = {
            ...baseStyling,
            ...config.Styles?.dark ?? {},
            color: tgColor
        };

        decorationsArray.push({ range: new vscode.Range(pos.line, pos.offset, pos.line, pos.offset + textToDraw.length),
            renderOptions:
            {
                dark: 
                {
                    before: darkStyling
                },
                light: 
                {
                    before: lightStyling
                },
            }
        });
    }
    
    editor.setDecorations(config.UnfocusedDecoration, backgroundDecorations);
    editor.setDecorations(config.Decoration, decorationsArray);
}

type DecorationStyles = {
    colors: string[];
    borderColor: string;
    fontWeight: string;
    width: string;
};

export type StylesConfiguration = DecorationStyles & {
    [color in "dark" | "light"]: DecorationStyles;
};

export const DEFAULT_STYLES: StylesConfiguration = {
    borderColor: '#cccccc',
    fontWeight: 'bold',
    colors: ['#ff5555', 'yellow', 'lime', 'magenta'],
    width: '0px',
    dark: {
        colors: ['#ff5555', 'yellow', 'lime', 'magenta'],
        borderColor: '#cccccc',
        fontWeight: 'bold',
        width: '0px'
    },
    light: {
        colors: ['#ff5555', '#323D00', '#190096', '#750042'],
        borderColor: '#cccccc',
        fontWeight: 'bold',
        width: '0px'
    }
};

export class Configuration
{
    constructor(unfocused: vscode.TextEditorDecorationType, 
        decoration: vscode.TextEditorDecorationType, 
        allowJumpToWordlessLine: boolean,
        styles: StylesConfiguration)
    {
        this.UnfocusedDecoration = unfocused;
        this.Decoration = decoration;
        this.AllowJumpingToWordlessLine = allowJumpToWordlessLine;
        this.Styles = styles;
    }

    UnfocusedDecoration: vscode.TextEditorDecorationType;
    Decoration: vscode.TextEditorDecorationType;
    AllowJumpingToWordlessLine: boolean;
    Styles: StylesConfiguration;
}

export class ActiveCommandContext
{
    private editor: vscode.TextEditor;
    private config: Configuration;
    private onDone: () => void;
    private active = false;

    isEnteringFilter = false;

    // NOTE: This has been added back to singleCharacterSet.  When implementing filters, do not forget to remove this from singleCharacterSet.
    // Making this comment ridiculous so I don't miss it later. // filterToggleKey = 'f';

    filter = '';
    searchMode = SearchMode.TokenStart;
    keyMelody = '';

    private positions: Position[] = [];
    private filteredPositions: Position[] = [];

    constructor(editor: vscode.TextEditor, config: Configuration, searchMode: SearchMode, onDone: () => void)
    {
        this.editor = editor;
        this.config = config;
        this.searchMode = searchMode;
        this.onDone = onDone;
    }

    start(): void
    {
        this.active = true;
        this.positions = findCandidatePositions(this.editor, this, this.config);
        this.filteredPositions = this.positions;
        this.render();
    }

    cancel(): void
    {
        if (!this.active) return;
        this.finish();
    }

    onKey(key: string | number | null): void
    {
        if (!this.active) return;

        if (key === null)
        {
            this.finish();
            return;
        }

        let found = false;

        // If backspace...
        if (key === -1)
        {
            // If we're inputting the filter, backspace
            if (this.isEnteringFilter)
            {
                if (this.filter.length === 0)
                {
                    this.isEnteringFilter = false;
                }
                else
                {
                    this.filter = this.filter.substring(0, this.filter.length - 1);
                }
            }
            else
            {
                if (this.keyMelody.length > 0)
                {
                    found = true;
                    this.keyMelody = this.keyMelody.substring(0, this.keyMelody.length - 1);
                }
            }
        }
        else
        {
            if (key === 'INCRMODE')
            {
                // Switch modes on tab pressed
                this.searchMode = (this.searchMode + 1) % SearchMode.Count;
                this.positions = findCandidatePositions(this.editor, this, this.config);
            }
            else if (key === 'DECRMODE')
            {
                this.searchMode = this.searchMode - 1;
                if (this.searchMode < 0)
                {
                    this.searchMode = SearchMode.Count - 1;
                }
                this.positions = findCandidatePositions(this.editor, this, this.config);
            }
            else if (typeof key === 'string' && isCharNumber(key.charCodeAt(0)))
            {
                // Use 1-N for mode switching
                const num = key.charCodeAt(0) - 48 - 1;
                // console.log(`Number pressed - found ${num}, max == ${SearchMode.Count}`);
                if (num >= 0 && num < SearchMode.Count)
                {
                    this.searchMode = num;
                    if (this.searchMode < 0)
                    {
                        this.searchMode = SearchMode.Count - 1;
                    }
                    this.positions = findCandidatePositions(this.editor, this, this.config);
                }
            }
            else
            {
                this.keyMelody += key;
            }

            // if (key === context.filterToggleKey)
            // {
            //     context.isEnteringFilter = true;
            // }
            // else
            // {
            // Add key to melody

            for(const pos of this.filteredPositions)
            {
                if (pos.combo.startsWith(this.keyMelody.toLowerCase()))
                {
                    found = true;
                }
            }
            // }
        }

        if (found)
        {
            if (this.keyMelody.length > 0)
            {
                this.filteredPositions = this.positions.filter((v)=>v.combo.startsWith(this.keyMelody.toLowerCase()));
            }
            else
            {
                this.filteredPositions = this.positions;
            }
        }
        else 
        {
            this.keyMelody = this.keyMelody.substring(0, this.keyMelody.length - 1);
        }

        if (this.filteredPositions.length <= 1)
        {
            if (this.filteredPositions.length === 1)
            {
                this.jumpTo(this.filteredPositions[0]);
            }
            this.finish();
        }
        else
        {
            this.render();
        }
    }

    private jumpTo(pos: Position): void
    {
        let selection;
        if (isCharUpperAlpha(this.keyMelody.charCodeAt(this.keyMelody.length - 1)))
        {
            // TODO: Do we want fancier logic here?
            const startLine = this.editor.selection.start.line;
            const startChar = this.editor.selection.start.character;

            const endLine = pos.line;
            const endChar = pos.offset;

            selection = new vscode.Selection(startLine, startChar, endLine, endChar);
        }
        else
        {
            selection = new vscode.Selection(pos.line, pos.offset, pos.line, pos.offset);
        }

        this.editor.selection = selection;
    }

    private render(): void
    {
        clearDecorations(this.config, this.editor);
        decoratePositions(this.config, this, this.editor, this.filteredPositions);
    }

    private finish(): void
    {
        if (!this.active) return;
        this.active = false;
        clearDecorations(this.config, this.editor);
        this.onDone();
    }
}
