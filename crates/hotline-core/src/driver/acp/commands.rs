//! Fork-only: the conversation's slash commands and the agent's guess at the
//! next prompt, kept on the session so the message box can offer them.
//!
//! An agent announces its commands with `available_commands_update`, often
//! right after `session/load` while Hotline is still skipping the replayed
//! history, so this is read before that skip: the list is the live
//! session's, not history. A predicted prompt arrives as
//! `prompt_suggestions_update` once a turn is over; an empty list, or work
//! starting, withdraws it. Subagents and other sessions keep their own of
//! both, so only the conversation's own session is read.

use super::translate::sender_is_own;
use super::*;
use crate::contract::SlashCommand;

/// Keeps an `available_commands_update` or `prompt_suggestions_update` from
/// the conversation's own session on its info. Answers whether the update
/// was one of them, which then needs nothing more.
pub(super) fn heard(live: &Live, notification: &session::RawSessionUpdate) -> bool {
    let kind = notification
        .update
        .get("sessionUpdate")
        .and_then(Value::as_str);
    match kind {
        Some("available_commands_update") => {
            if sender_is_own(live, &notification.session_id)
                && let Ok(update) = serde_json::from_value::<acp::AvailableCommandsUpdate>(
                    notification.update.clone(),
                )
            {
                let commands = slash_commands(&update.available_commands);
                let mut session = lock(&live.session);
                if session.info.slash_commands != commands {
                    session.info.slash_commands = commands;
                    drop(session);
                    live.publish_info();
                }
            }
            true
        }
        Some("prompt_suggestions_update") => {
            if !live.replaying.load(Ordering::SeqCst)
                && sender_is_own(live, &notification.session_id)
                && let Ok(update) = serde_json::from_value::<acp::PromptSuggestionsUpdate>(
                    notification.update.clone(),
                )
            {
                set_suggestion(live, suggestion(&update));
            }
            true
        }
        _ => false,
    }
}

fn set_suggestion(live: &Live, suggestion: Option<String>) {
    let mut session = lock(&live.session);
    if session.info.prompt_suggestion != suggestion {
        session.info.prompt_suggestion = suggestion;
        drop(session);
        live.publish_info();
    }
}

/// The commands as the window lists them: the name without its slash, what
/// it does, and the hint for what follows it.
pub(super) fn slash_commands(available: &[acp::AvailableCommand]) -> Vec<SlashCommand> {
    available
        .iter()
        .map(|command| SlashCommand {
            name: command.name.trim_start_matches('/').to_string(),
            description: Some(command.description.clone()).filter(|text| !text.trim().is_empty()),
            hint: command.input.as_ref().and_then(|input| match input {
                acp::AvailableCommandInput::Unstructured(input) => {
                    Some(input.hint.clone()).filter(|hint| !hint.trim().is_empty())
                }
                _ => None,
            }),
        })
        .filter(|command| !command.name.is_empty())
        .collect()
}

/// The first suggestion's words, or none when it has none: the message box
/// takes text, and a suggestion of only a file link has nothing to show.
pub(super) fn suggestion(update: &acp::PromptSuggestionsUpdate) -> Option<String> {
    let first = update.suggestions.first()?;
    let words: Vec<&str> = first
        .prompt
        .iter()
        .filter_map(|block| match block {
            acp::ContentBlock::Text(text) => Some(text.text.as_str()),
            _ => None,
        })
        .collect();
    let joined = words.join("").trim().to_string();
    (!joined.is_empty()).then_some(joined)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commands_drop_their_slash_and_keep_description_and_hint() {
        let update: acp::AvailableCommandsUpdate = serde_json::from_value(serde_json::json!({
            "availableCommands": [
                { "name": "review", "description": "Review a pull request", "input": { "hint": "PR number" } },
                { "name": "/compact", "description": "" },
                { "name": "", "description": "nameless" }
            ]
        }))
        .unwrap();
        let commands = slash_commands(&update.available_commands);
        assert_eq!(commands.len(), 2);
        assert_eq!(commands[0].name, "review");
        assert_eq!(
            commands[0].description.as_deref(),
            Some("Review a pull request")
        );
        assert_eq!(commands[0].hint.as_deref(), Some("PR number"));
        assert_eq!(commands[1].name, "compact");
        assert_eq!(commands[1].description, None);
        assert_eq!(commands[1].hint, None);
    }

    #[test]
    fn a_suggestion_is_its_first_prompts_words_and_an_empty_list_is_none() {
        let update: acp::PromptSuggestionsUpdate = serde_json::from_value(serde_json::json!({
            "suggestions": [{ "prompt": [{ "type": "text", "text": "  run the tests  " }] }]
        }))
        .unwrap();
        assert_eq!(suggestion(&update).as_deref(), Some("run the tests"));
        let empty: acp::PromptSuggestionsUpdate =
            serde_json::from_value(serde_json::json!({ "suggestions": [] })).unwrap();
        assert_eq!(suggestion(&empty), None);
    }
}
