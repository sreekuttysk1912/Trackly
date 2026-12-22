from django.conf import settings
from django.db import models


class Group(models.Model):
    name = models.CharField(max_length=100)
    description = models.CharField(max_length=200, blank=True)
    code = models.CharField(max_length=10, unique=True)
    budget = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class GroupMember(models.Model):
    group = models.ForeignKey(
        Group,
        on_delete=models.CASCADE,
        related_name="members"
    )
    name = models.CharField(max_length=100)
    user_id = models.CharField(max_length=100, blank=True)
    role = models.CharField(max_length=20, default="Member")

    class Meta:
        unique_together = ("group", "name")

    def __str__(self):
        return f"{self.name} - {self.group.name}"


class Expense(models.Model):
    title = models.CharField(max_length=200)
    paid_by = models.CharField(max_length=100, blank=True, default="")
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    category = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    date = models.DateField()

    # Account ID of the user who created this expense
    user_id = models.CharField(
        max_length=100,
        null=True,
        blank=True
    )

    # GroupMember IDs selected in Split Between
    split_between = models.JSONField(
        default=list,
        blank=True
    )

    group = models.ForeignKey(
        Group,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="expenses"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.title} - ₹{self.amount}"


class GroupInvitation(models.Model):
    STATUS_CHOICES = [
        ("Pending", "Pending"),
        ("Accepted", "Accepted"),
        ("Rejected", "Rejected"),
    ]

    group = models.ForeignKey(
        Group,
        on_delete=models.CASCADE,
        related_name="invitations"
    )
    invited_email = models.EmailField()
    invited_by_name = models.CharField(max_length=100)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="Pending"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return (
            f"{self.invited_email} - {self.group.name} "
            f"({self.status})"
        )


class UserSettings(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="trackly_settings"
    )

    theme = models.CharField(
        max_length=10,
        default="light"
    )
    notifications = models.BooleanField(default=True)
    expense_alerts = models.BooleanField(default=True)
    budget_alerts = models.BooleanField(default=True)

    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Settings for {self.user.username}"
        
class UserProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="trackly_profile"
    )
    phone = models.CharField(max_length=20, blank=True, default="")
    location = models.CharField(max_length=150, blank=True, default="Kerala, India")
    bio = models.CharField(
        max_length=250,
        blank=True,
        default="Managing group expenses easily with Trackly."
    )
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Profile for {self.user.username}"
class Notification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="trackly_notifications"
    )

    title = models.CharField(max_length=200)
    message = models.TextField()

    notification_type = models.CharField(
        max_length=50,
        default="general"
    )

    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} - {self.user.username}"