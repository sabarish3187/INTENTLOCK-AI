from backend.content_scan import ContentScanner, ScanResult


def check_content(content, approved_emails=None):

    scanner = ContentScanner(
        approved_emails=approved_emails or []
    )

    return scanner.scan(content)


def is_safe_content(content, approved_emails=None):

    result = check_content(
        content,
        approved_emails
    )

    return result.safe
