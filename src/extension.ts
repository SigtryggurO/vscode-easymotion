// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';

import { ActiveCommandContext, Configuration, DEFAULT_STYLES, SearchMode, StylesConfiguration } from './command';

// this method is called when your extension is activated
// your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) 
{
    console.log('Easy motion initializing...');

    const unfocusedTextDecoration = vscode.window.createTextEditorDecorationType({
        color: '#777777',
        fontWeight: '0'
    });

    const textDecoration = vscode.window.createTextEditorDecorationType({
        opacity: '0'
    });

    const vsConfigOptions = vscode.workspace.getConfiguration('vscode-easymotion');
    const config = new Configuration
    (
        unfocusedTextDecoration,
        textDecoration,
        vsConfigOptions.get<boolean>('allowJumpingToWordlessLines', true),
        vsConfigOptions.get<StylesConfiguration>('styles', DEFAULT_STYLES)
    );
    
    let commandContext : ActiveCommandContext | null = null;

    const cleanupJump = ()=>
    {
        commandContext = null;
        vscode.commands.executeCommand('setContext', 'vscodeEasyMotionJumping', false);
    };

    const startJump = (editor: vscode.TextEditor, searchMode: SearchMode)=>
    {
        if (commandContext) return;

        vscode.commands.executeCommand('setContext', 'vscodeEasyMotionJumping', true);
        commandContext = new ActiveCommandContext(editor, config, searchMode, cleanupJump);
        commandContext.start();
    };

    const exitJump = ()=>
    {
        if (commandContext)
        {
            commandContext.cancel();
        }
    };

    // Jump to Word Command
    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.jumpToWord', () => 
    {
        const editor = vscode.window.activeTextEditor;
        if (editor)
        {
            startJump(editor, SearchMode.TokenStart);
        }
        else
        {
            vscode.window.showErrorMessage('You can only jump with an active text editor.');
        }
    }));

    // Jump to End of Word Command
    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.jumpToEndOfWord', () => 
    {
        const editor = vscode.window.activeTextEditor;
        if (editor)
        {
            startJump(editor, SearchMode.TokenEnd);
        }
        else
        {
            vscode.window.showErrorMessage('You can only jump with an active text editor.');
        }
    }));

    // Cancel
    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.cancelJump', exitJump));

    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.incrementSearchMode', ()=>
    { 
        if (commandContext) commandContext.onKey('INCRMODE');
    }));
    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.decrementSearchMode', ()=>
    { 
        if (commandContext) commandContext.onKey('DECRMODE'); 
    }));

    // Backspace support (TODO: Is there a better way to detect this?)
    context.subscriptions.push(vscode.commands.registerCommand('vscode-easymotion.backspaceJumpMelody', ()=>
    {
        if (commandContext)
        {
            if (commandContext.keyMelody.length === 0)
            {
                exitJump();
                return;
            }
            else
            {
                commandContext.onKey(-1);
                return;
            }
        }
    }));

    // Key listener
    context.subscriptions.push(vscode.commands.registerCommand('type', args => 
    {
        if (commandContext) 
        {
            commandContext.onKey(args.text);
            return;
        }
        
        vscode.commands.executeCommand('default:type', args);
    }));
    
    context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(event => 
    {
        exitJump();
    }));
}

// this method is called when your extension is deactivated
export function deactivate() 
{}
