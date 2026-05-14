use std::path::Path;

use crate::models::AdminRequirement;

pub fn assess_admin_requirement(action: &str, path: Option<&str>) -> AdminRequirement {
    let protected = path.map(is_protected_path).unwrap_or(false);
    let system_action = matches!(action, "installGlobalFfmpeg" | "editSystemPath");

    if system_action {
        AdminRequirement {
            required: true,
            reason: "This action changes system-wide software or environment variables.".to_string(),
            recommended_action: "Use portable FFmpeg inside the app folder to avoid administrator permission.".to_string(),
        }
    } else if protected {
        AdminRequirement {
            required: true,
            reason: "The selected folder is protected by Windows and normally requires administrator permission.".to_string(),
            recommended_action: "Choose another folder in your user profile, such as Videos or Documents.".to_string(),
        }
    } else {
        AdminRequirement {
            required: false,
            reason: "This action can run as a standard user.".to_string(),
            recommended_action: "No administrator permission is needed.".to_string(),
        }
    }
}

fn is_protected_path(path: &str) -> bool {
    if !cfg!(windows) {
        return false;
    }

    let normalized = Path::new(path).to_string_lossy().to_ascii_lowercase();
    normalized.starts_with("c:\\program files")
        || normalized.starts_with("c:\\program files (x86)")
        || normalized.starts_with("c:\\windows")
        || normalized.starts_with("c:\\programdata")
}
