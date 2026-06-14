#compdef fahmikun fahmikun-backup fahmikun-calendar fahmikun-contacts fahmikun-cookbook fahmikun-docs fahmikun-gallery fahmikun-mail fahmikun-mcp fahmikun-memory fahmikun-notes fahmikun-personal fahmikun-preset fahmikun-research fahmikun-sessions fahmikun-signature fahmikun-skills fahmikun-tasks fahmikun-theme fahmikun-webhook
# Zsh tab-completion for the fahmikun umbrella + sub-CLIs.
#
# Drop in any directory on $fpath, e.g.:
#     fpath=(/path/to/fahmikun-ui/scripts/_completion $fpath)
#     autoload -U compinit; compinit
#
# Then `fahmikun <tab>` completes subcommands; `fahmikun mail <tab>`
# completes mail subcommands; `fahmikun-mail <tab>` works the same.

_fahmikun_scripts_dir() {
    local self="${(%):-%x}"
    while [[ -L "$self" ]]; do self="$(readlink "$self")"; done
    cd "${self:h}/.." && pwd
}

typeset -gA _fahmikun_subs

_fahmikun_refresh() {
    _fahmikun_subs=()
    local dir="$(_fahmikun_scripts_dir)"
    local py="$dir/../venv/bin/python"
    [[ -x "$py" ]] || py="$(command -v python3)"
    local f sub help_out commands
    for f in "$dir"/fahmikun-*; do
        [[ -x "$f" ]] || continue
        case "$f" in
            *.bak|*.pyc|*.pre-*) continue ;;
        esac
        sub="${${f:t}#fahmikun-}"
        help_out=$("$py" "$f" --help 2>/dev/null) || continue
        commands=$(echo "$help_out" | grep -oE '\{[a-z0-9_,-]+\}' | head -1 \
            | tr -d '{}' | tr ',' ' ')
        _fahmikun_subs[$sub]="$commands"
    done
}

_fahmikun() {
    [[ ${#_fahmikun_subs} -eq 0 ]] && _fahmikun_refresh

    local cmd="${words[1]}"

    if [[ "$cmd" == "fahmikun" ]]; then
        if (( CURRENT == 2 )); then
            local -a subs=(${(k)_fahmikun_subs} help)
            _describe 'subcommand' subs
            return
        fi
        local sub="${words[2]}"
        if [[ "$sub" == "help" ]] && (( CURRENT == 3 )); then
            local -a subs=(${(k)_fahmikun_subs})
            _describe 'subcommand' subs
            return
        fi
        if (( CURRENT == 3 )); then
            local -a sc=(${(s/ /)_fahmikun_subs[$sub]})
            _describe 'command' sc
            return
        fi
        return
    fi

    # fahmikun-foo <tab>
    local sub="${cmd#fahmikun-}"
    if (( CURRENT == 2 )); then
        local -a sc=(${(s/ /)_fahmikun_subs[$sub]})
        _describe 'command' sc
        return
    fi
}

_fahmikun "$@"
